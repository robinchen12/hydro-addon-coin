import {
    db, Context, UserModel, DomainModel, SettingModel, RecordModel, TokenModel, SystemModel, StorageModel, Handler, UserNotFoundError, UserAlreadyExistError, NotFoundError, ValidationError, param, PRIV, Types, query, STATUS, requireSudo, Logger
} from 'hydrooj';
import { CoinModel, GoodsModel, collFirstAC } from './model';
import path from 'path';

const logger = new Logger('score-reward');

//展示所有
class CoinShowHandler extends Handler {
    @query('page', Types.PositiveInt, true)
    @query('groupName', Types.String, true)
    async get(domainId: string, page = 1, groupName?: string) {
        const filter: any = { coin_now: { $exists: true } };

        const groups = await UserModel.listGroup(domainId);
        if (groupName) {
            const groupInfo = groups.find((g) => g.name === groupName);
            if (groupInfo) {
                const filteredUids = groupInfo.uids.filter(uid => uid > 1);
                filter._id = { $in: filteredUids };
            }
        }

        const [dudocs, upcount] = await this.paginate(
            UserModel.getMulti(filter).sort({ coin_now: -1 }),
            page,
            'ranking'
        );
        const udict = await UserModel.getList(domainId, dudocs.map((x) => x._id));
        const udocs = dudocs.map((x) => udict[x._id]);

        this.response.template = 'coin_show.html';
        this.response.body = { udocs, upcount, page, groupName, groups };
    }
}

//发放硬币
class CoinIncHandler extends Handler {
    @requireSudo
    @query('uidOrName', Types.UidOrName, true)
    async get(domainId: string, uidOrName: string) {
        this.response.template = 'coin_inc.html';
        this.response.body = { uidOrName };
    }

    @requireSudo
    @param('uidOrName', Types.UidOrName)
    @param('amount', Types.Int)
    @param('text', Types.String)
    async post(domainId: string, uidOrName: string, amount: number, text: string) {
        const udoc = await UserModel.getById(domainId, +uidOrName)
            || await UserModel.getByUname(domainId, uidOrName)
            || await UserModel.getByEmail(domainId, uidOrName);
        if (!udoc) {
            throw new UserNotFoundError(uidOrName);
        }
        if (udoc._id === 0) {
            throw new ValidationError('uname', '', '不能向 Guest 用户发放硬币');
        }  
        await CoinModel.inc(udoc._id, this.user._id, amount, text);
        this.response.redirect = this.url('coin_inc');
    }
}

//账单
class CoinBillHandler extends Handler {
    @query('uid', Types.Int, true)
    @query('page', Types.PositiveInt, true)
    async get(domainId: string, uid = this.user._id, page = 1) {
        const udoc = await UserModel.getById(domainId, uid);
        const [bills, upcount] = await this.paginate(
            await CoinModel.getUserBill(uid),
            page,
            'ranking'
        );

        const uids = new Set<number>([
            ...bills.map((x) => x.userId),
            ...bills.map((x) => x.rootId),
        ]);
        const udict = await UserModel.getList(domainId, Array.from(uids));

        this.response.template = 'coin_bill.html';
        this.response.body = { udoc, bills, upcount, page, udict };
    }
}

//批量导入硬币
class CoinImportHandler extends Handler {
    async get() {
        this.response.body.coins = [];
        this.response.template = 'coin_import.html';
    }

    @param('coins', Types.Content)
    @param('draft', Types.Boolean)
    async post(domainId: string, _coins: string, draft: boolean) {
        const coins = _coins.split('\n');
        const udocs: { uid: number, username: string, amount: number, text: string }[] = [];
        const messages = [];

        for (const i in coins) {
            const u = coins[i];
            if (!u.trim()) continue;
            let [username, amount, text] = u.split('\t').map((t) => t.trim());
            if (username && !amount && !text) {
                const data = u.split(',').map((t) => t.trim());
                [username, amount, text] = data;
            }

            if (!username) continue;
            amount = parseInt(amount, 10);
            if (isNaN(amount)) {
                messages.push(`Line ${+i + 1}:  Invalid amount.`);
                continue;
            }

            const user = await UserModel.getByUname(domainId, username);
            if (!user) {
                messages.push(`Line ${+i + 1}: User ${username} not found.`);
                continue;
            }

            udocs.push({
                uid: user._id, username, amount, text
            });
        }

        messages.push(`${udocs.length} coin records found.`);

        if (!draft) {
            for (const udoc of udocs) {
                try {
                    if (!udoc.amount || udoc.amount === 0) continue;  
                    await CoinModel.inc(udoc.uid, this.user._id, udoc.amount, udoc.text);
                } catch (e) {
                    messages.push(e.message);
                }
            }
        }
        this.response.body.coins = udocs;
        this.response.body.messages = messages;
    }
}

//增加商品
class GoodsAddHandler extends Handler {
    async get() {
        this.response.template = 'goods_edit.html';
        this.response.body = {
            page_name: 'goods_add',
        };
    }

    @param('name', Types.String)
    @param('price', Types.Int)
    @param('num', Types.Int)
    @param('desc', Types.Content, true)
    async post(domainId: string, name: string, price: number, num: number, desc?: string) {
        const file = this.request.files?.pic;
        const goodsId = await GoodsModel.add(name, price, num, desc);
        if (file) {
            const storagePath = `goods/${goodsId}/pic`;
            await StorageModel.put(storagePath, file.filepath || file.path);
            await GoodsModel.setPic(goodsId, storagePath);
        }
        this.response.body = { success: true };
    }
}

//管理商品
class GoodsManageHandler extends Handler {
    @query('page', Types.PositiveInt, true)
    async get(domainId: string, page = 1) {
        const [ddocs, dpcount] = await this.paginate(
            await GoodsModel.getMulti(),
            page,
            'ranking'
        );
        this.response.template = 'goods_manage.html';
        this.response.body = { ddocs, dpcount, page };
    }
}

class GoodsEditHandler extends Handler {
    @param('id', Types.PositiveInt)
    async get(domainId: string, id: number) {
        const goods = await GoodsModel.get(id);
        if (!goods) throw new NotFoundError(`商品 ${id} 不存在！`);
        this.response.template = 'goods_edit.html';
        this.response.body = { goods };
    }
  
    @param('id', Types.PositiveInt)
    @param('name', Types.String)
    @param('price', Types.Int)
    @param('num', Types.Int)
    @param('desc', Types.Content, true)
    async postUpdate(domainId: string, id: number, name: string, price: number, num: number, desc?: string) {
        const goods = await GoodsModel.get(id);
        if (!goods) throw new NotFoundError(`商品 ${id} 不存在！`);
        await GoodsModel.edit(id, name, price, num, desc);
        // 处理图片上传
        const file = this.request.files?.pic;
        if (file) {
            // 删除旧图片
            if (goods.pic) {
                await StorageModel.del([goods.pic]);
            }
            const storagePath = `goods/${id}/pic`;
            await StorageModel.put(storagePath, file.filepath || file.path);
            await GoodsModel.setPic(id, storagePath);
        }
        this.response.redirect = this.url('goods_manage');
    }

    @param('id', Types.PositiveInt)
    async postDeletePic(domainId: string, id: number) {
        const goods = await GoodsModel.get(id);
        if (!goods) throw new NotFoundError(`商品 ${id} 不存在！`);
        if (goods.pic) {
            await StorageModel.del([goods.pic]);
            await GoodsModel.setPic(id, null);
        }
        this.response.redirect = this.url('goods_edit', { id });
    }

    @param('id', Types.PositiveInt)
    async postDelete(domainId: string, id: number) {
        const goods = await GoodsModel.get(id);  
        // 删除商品时同时清理图片  
        if (goods?.pic) {
            await StorageModel.del([goods.pic]);  
        }
        await GoodsModel.delete(id);
        this.response.redirect = this.url('goods_manage');
    }
}

//兑换商城
class CoinMallHandler extends Handler {
    @query('page', Types.PositiveInt, true)
    async get(domainId: string, page = 1) {
        const [ddocs, dpcount] = await this.paginate(
            await GoodsModel.getMulti(),
            page,
            12
        );
        this.response.template = 'coin_mall.html';
        this.response.body = { ddocs, dpcount, page };
    }
}

class GoodsPicHandler extends Handler {
    @param('id', Types.PositiveInt)
    async get(domainId: string, id: number, ext: string) {
        const goods = await GoodsModel.get(id);
        if (!goods?.pic) throw new NotFoundError(`商品 ${id} 图片不存在`);
        this.response.redirect = await StorageModel.signDownloadLink(goods.pic);
    }
}

//兑换商品
class CoinExchangeHandler extends Handler {
    @param('id', Types.PositiveInt)
    async get(domainId: string, id: number, uid = this.user._id) {
        const goods = await GoodsModel.get(id);
        if (!goods) throw new NotFoundError(`商品 ${id} 不存在！`);
        const udoc = await UserModel.getById(domainId, uid);
        this.response.template = 'coin_exchange.html';
        this.response.body = { udoc, goods };
    }

    @param('id', Types.PositiveInt)
    @param('num', Types.Int)
    async post(domainId: string, id: number, num: number) {
        const goods = await GoodsModel.get(id);
        if (!goods) throw new NotFoundError(`商品 ${id} 不存在！`);
        if (num <= 0) throw new ValidationError('num', '', '商品数量必须大于0');

        const totalCost = goods.price * num;

        // 1. 原子扣库存
        const stockOk = await GoodsModel.updateStock(id, -num);
        if (!stockOk) throw new ValidationError('num', '', `商品 ${goods.name} 库存不足`);

        // 2. 原子扣减 + 写流水
        const ok = await CoinModel.decr(this.user._id, 1, totalCost, `兑换：${goods.name}×${num}`, id);
        if (!ok) {
            await GoodsModel.updateStock(id, num);  // 回滚库存
            throw new ValidationError('coin_now', '', '你的硬币不够');
        }
        this.response.redirect = this.url('coin_myrecord');
    }
}

//我的兑换记录
class CoinMyRecordHandler extends Handler {
    @query('page', Types.PositiveInt, true)
    async get(domainId: string, page = 1, uid = this.user._id) {
        const [bills, upcount] = await this.paginate(
            await CoinModel.getUserRecord(uid),
            page,
            'ranking'
        );

        const uids = new Set<number>([
            ...bills.map((x) => x.userId),
            ...bills.map((x) => x.rootId),
        ]);
        const udict = await UserModel.getList(domainId, Array.from(uids));

        this.response.template = 'coin_myrecord.html';
        this.response.body = { bills, upcount, page, udict };
    }

    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        const bill = await CoinModel.getBill(id);
        if (!bill) throw new NotFoundError(`订单 ${id} 不存在！`);
        if (bill.userId !== this.user._id) {
            throw new ValidationError('用户', '', `您无权操作他人订单！`);
        }
        const gid = bill.status;
        if (typeof gid !== 'number' || gid <= 0) {
            throw new ValidationError('订单', '', `订单 ${id} 已确认，无法取消`);
        }

        // 原子操作：只有 status >= 1 时才标记为 -1，防止并发重复取消
        const updated = await CoinModel.cancelBill(id);
        if (!updated) {
            throw new ValidationError('订单', '', `订单 ${id} 已被处理，无法取消`);
        }

        const amount = 0 - bill.amount;
        const num = parseInt(bill.text.split('×').pop(), 10);
        if (isNaN(num) || num <= 0) {  
            throw new ValidationError('订单', '', `订单 ${id} 数据异常，无法取消`);  
        } 
        // 恢复库存和退还硬币
        await GoodsModel.updateStock(gid, num);
        await UserModel.inc(this.user._id, 'coin_now', amount);
        // 最后删除订单 
        await CoinModel.deleteBill(id);
        this.response.body = { success: true };
    }
}

//兑换中心
class CoinRecordHandler extends Handler {  
    @query('uid', Types.Int, true)  
    @query('page', Types.PositiveInt, true)  
    @query('status', Types.String, true)  
    async get(domainId: string, uid = 0, page = 1, status?: string) {  
        const statusFilter = (status === '0' || status === '1') ? Number(status) : undefined;  
        const [bills, upcount] = await this.paginate(  
            await CoinModel.getUserRecord(uid, statusFilter),  
            page,  
            'ranking'  
        );  
  
        const uids = new Set<number>([  
            ...bills.map((x) => x.userId),  
            ...bills.map((x) => x.rootId),  
        ]);  
        const udict = await UserModel.getList(domainId, Array.from(uids));  
  
        this.response.template = 'coin_record.html';  
        this.response.body = { uid, bills, upcount, page, udict, status: status || '' };  
    }

    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        const bill = await CoinModel.getBill(id);
        if (!bill) throw new NotFoundError(`订单 ${id} 不存在！`);
        const gid = bill.status;
        if (typeof gid !== 'number' || gid === 0) {
            throw new ValidationError('订单', '', `订单 ${id} 无法兑换`);
        }
        await CoinModel.updateBill(id, { rootId: this.user._id, text: bill.text, status: 0 });
        this.response.body = { success: true };
    }
}

//赠送硬币
class CoinGiftHandler extends Handler {
    @query('uidOrName', Types.UidOrName, true)
    async get(domainId: string, uidOrName: string) {
        this.response.template = 'coin_gift.html';
        this.response.body = { uidOrName };
    }

    @param('password', Types.Password)
    @param('uidOrName', Types.UidOrName)
    @param('amount', Types.Int)
    async post(domainId: string, password: string, uidOrName: string, amount: number) {
        if (amount <= 0) {
            throw new ValidationError('amount', '', '赠送的硬币必须大于0');
        }
        const udoc = await UserModel.getById(domainId, +uidOrName)
            || await UserModel.getByUname(domainId, uidOrName)
            || await UserModel.getByEmail(domainId, uidOrName);
        if (!udoc) throw new UserNotFoundError(uidOrName);
        if (udoc._id === this.user._id) throw new ValidationError('uname', '', '不能赠送给自己硬币');
        if (udoc._id === 0) throw new ValidationError('uname', '', '不能向 Guest 用户赠送硬币');
        await this.user.checkPassword(password);

        const ok = await CoinModel.transfer(
            this.user._id, udoc._id, amount,
            `赠送：送给（${udoc.uname}）。`,
            `赠送：来自（${this.user.uname}）。`,
        );
        if (!ok) throw new ValidationError('coin_now', '', '你的硬币不够');
        this.response.body = { success: true };
    }
}

//用户修改用户名
class UnameChangeHandler extends Handler {
    async get({ domainId }) {
        const udoc = await UserModel.getById(domainId, this.user._id);
        const coinCost = SystemModel.get('coin.uname_change_cost') || 20;
        const uidOrName = udoc.uname;
        this.response.template = 'uname_change.html';
        this.response.body = { uidOrName, coinCost };
    }

    @param('password', Types.Password)
    @param('newUname', Types.Username)
    async postFree(domainId: string, password: string, newUname: string) {
        if (/^[+-]?\d+$/.test(newUname.trim())) throw new ValidationError('newUname', '', '用户名不能为纯数字');
        if (this.user.olduname) throw new ValidationError('修改次数', '', '修改次数已达上限');
        const udoc = await UserModel.getById(domainId, +newUname)
            || await UserModel.getByUname(domainId, newUname)
            || await UserModel.getByEmail(domainId, newUname);
        if (udoc) throw new UserAlreadyExistError(newUname);
        await this.user.checkPassword(password);

        await UserModel.setById(this.user._id, { olduname: this.user.uname });
        await UserModel.setUname(this.user._id, newUname);
        await TokenModel.delByUid(this.user._id);
        this.response.redirect = this.url('user_login');
    }
  
    @param('password', Types.Password)
    @param('newUname', Types.Username)
    async postBycoin(domainId: string, password: string, newUname: string) {
        if (/^[+-]?\d+$/.test(newUname.trim())) throw new ValidationError('newUname', '', '用户名不能为纯数字');
        const udoc = await UserModel.getById(domainId, +newUname)
            || await UserModel.getByUname(domainId, newUname)
            || await UserModel.getByEmail(domainId, newUname);
        if (udoc) throw new UserAlreadyExistError(newUname);
        await this.user.checkPassword(password);

        const coinCost = SystemModel.get('coin.uname_change_cost') || 20;
        const ok = await CoinModel.decr(this.user._id, 1, coinCost, '修改用户名');
        if (!ok) throw new ValidationError('coin_now', '', '你的硬币不够');

        await UserModel.setUname(this.user._id, newUname);
        await TokenModel.delByUid(this.user._id);
        this.response.redirect = this.url('user_login');
    }
}

class AiChatBuyHandler extends Handler {  
    async get({ domainId }) {  
        const pricePer10 = SystemModel.get('coin.pricePer10') || 10;  
        this.response.template = 'ai_chat_buy.html';  
        this.response.body = {  
            pricePer10,  
            currentCount: this.user.aiChatPermanent || 0,  
        };  
    }  
  
    @param('count', Types.PositiveInt)  
    async post({ domainId }, count: number) {  
        const pricePer10 = SystemModel.get('coin.pricePer10') || 10;  
        const price = Math.ceil(count / 10) * pricePer10;  
  
        // 扣减硬币  
        const ok = await CoinModel.decr(this.user._id, 1, price, `购买AI聊天次数×${count}`);  
        if (!ok) {  
            throw new ValidationError('coin_now', '', '你的硬币不够');  
        }  
  
        // 增加永久次数  
        await UserModel.inc(this.user._id, 'aiChatPermanent', count);  
  
        this.response.body = {  
            success: true,  
            newCount: this.user.aiChatPermanent || 0,  
        };  
    }  
}

class CoinSettingHandler extends Handler {
    async get({ domainId }) {
        this.response.template = 'domain_coin_setting.html';
        this.response.body = {
            coin_enabled: this.domain.coin_enabled || false,
            coin_contest_enabled: this.domain.coin_contest_enabled || false,
            coin_amount: this.domain.coin_amount || 2,
            coin_contest_amount: this.domain.coin_contest_amount || 2,
            coin_targets: this.domain.coin_targets || '',
        };
    }

    @param('coin_enabled', Types.Boolean)
    @param('coin_contest_enabled', Types.Boolean)
    @param('coin_amount', Types.Int)
    @param('coin_contest_amount', Types.Int)
    @param('coin_targets', Types.CommaSeperatedArray, true)
    async post( domainId: string, coin_enabled: boolean, coin_contest_enabled: boolean, coin_amount: number, coin_contest_amount: number, coin_targets: string[] = [] ) {
        await DomainModel.edit(domainId, {
            coin_enabled,
            coin_contest_enabled,
            coin_amount,
            coin_contest_amount,
            coin_targets: coin_targets.map(s => s.trim()).filter(Boolean),
        });
        this.back();
    }
}

// 配置项及路由
export async function apply(ctx: Context) {
    ctx.inject(['setting'], (c) => {
        c.setting.AccountSetting(
            SettingModel.Setting('setting_storage', 'coin_now', 0, 'number', 'coin_now', null, 3),
            SettingModel.Setting('setting_storage', 'coin_all', 0, 'number', 'coin_all', null, 3),
            SettingModel.Setting('setting_storage', 'aiChatPermanent', 0, 'number', 'aiChatPermanent', 'AI聊天永久次数', 3) 
        );
        c.setting.SystemSetting(
            SettingModel.Setting('domain_coin_setting', 'coin.uname_change_cost', 20, 'number', 'coin.uname_change_cost', '修改用户名所需硬币数量', 0),  
            SettingModel.Setting('domain_coin_setting', 'coin.pricePer10', 10, 'number', 'coin.ai_chat_pricePer10', '兑换10次AI聊天所需硬币数量', 0)  
        );
        c.setting.DomainSetting(
            SettingModel.Setting('setting_storage', 'coin_enabled', false, 'boolean', '自动发放硬币', '为该域启用首次AC硬币发放功能',3),
            SettingModel.Setting('setting_storage', 'coin_contest_enabled', false, 'boolean', '比赛/作业中也生效', '在比赛和作业中首次AC也发放硬币',3),
            SettingModel.Setting('setting_storage', 'coin_amount', 2, 'number', '普通题目硬币数量', '普通题目首次AC获得的硬币数量',3),
            SettingModel.Setting('setting_storage', 'coin_contest_amount', 2, 'number', '比赛/作业硬币数量', '比赛/作业题目首次AC获得的硬币数量',3),
            SettingModel.Setting('setting_storage', 'coin_targets', [], 'text', '限定发放对象', '留空则对所有用户生效', 3)
        );
    });

    ctx.on('record/judge', async (rdoc, updated, pdoc) => {
        try {
            if (rdoc.status !== STATUS.STATUS_ACCEPTED) return;
            if (!updated) return;

            const ddoc = await DomainModel.get(rdoc.domainId);
            const coinEnabled = ddoc?.coin_enabled || false;
            if (!coinEnabled) return;
            const coinContestEnabled = ddoc?.coin_contest_enabled || false;
            if (rdoc.contest && !coinContestEnabled) return;

            const result = await collFirstAC.updateOne(
                {
                    domainId: rdoc.domainId,
                    pid: rdoc.pid,
                    uid: rdoc.uid,
                    contest: rdoc.contest || null, 
                },
                {
                    $setOnInsert: {
                        _id: rdoc._id,
                        domainId: rdoc.domainId,
                        pid: rdoc.pid,
                        uid: rdoc.uid,
                        contest: rdoc.contest || null,
                        createdAt: new Date(),
                    },
                },
                { upsert: true },
            );

            // 只有首次AC时才发放硬币
            if (result.upsertedCount > 0) {
                const rawTargets = ddoc?.coin_targets || [];
                if (rawTargets.length > 0) {
                    const allowedUids = new Set<number>();
                    const groups = await UserModel.listGroup(rdoc.domainId);
                    for (const item of rawTargets) {
                        const trimmed = item.trim();
                        if (!trimmed) continue;

                        const group = groups.find((g) => g.name === trimmed);
                        if (group) {
                            for (const uid of group.uids) allowedUids.add(uid);
                        } else {
                            const uid = parseInt(trimmed, 10);
                            if (!Number.isNaN(uid)) allowedUids.add(uid);
                        }
                    }
                    if (!allowedUids.has(rdoc.uid)) return;
                }

                const isContest = !!rdoc.contest;
                const coinAmount = isContest
                    ? +(ddoc?.coin_contest_amount || ddoc?.coin_amount || 2)
                    : +(ddoc?.coin_amount || 2);
                const domainName = ddoc?.name || rdoc.domainId;
                const label = isContest
                    ? `答题：${domainName}（比赛题目 ${rdoc.pid}）`
                    : `答题：${domainName}（ID:${rdoc.pid}）`;
                await CoinModel.inc( rdoc.uid, ddoc.owner, coinAmount, label );
                logger.info(`User ${rdoc.uid} earned ${coinAmount} coins for first AC on problem ${rdoc.pid} in domain ${domainName}`);
            }
        } catch (error) {
            logger.error('Error in coin reward plugin:', error);
        }
    });

    ctx.on('handler/after/RecordDetail#get', async (that) => {
        const rdoc = that.response.body.rdoc;
        if (!rdoc || rdoc.uid !== that.user._id) return;
        const ddoc = await DomainModel.get(rdoc.domainId);
        const coinEnabled = ddoc?.coin_enabled || false;
        if (!coinEnabled) return;
        const coinContestEnabled = ddoc?.coin_contest_enabled || false;
        if (rdoc.contest && !coinContestEnabled) return;
        const coinAmount = +(ddoc?.coin_amount || 2);
        // 检查用户是否已经AC过该题（通过 collStat 表查询）
        const existing = await collFirstAC.findOne({
            domainId: rdoc.domainId,
            pid: rdoc.pid,
            uid: rdoc.uid,
            contest: rdoc.contest || null,
        });
        that.UiContext.coinEnabled = true;
        that.UiContext.coinAmount = coinAmount;
        that.UiContext.coinHasAC = !!existing;
    });

    ctx.Route('coin_show', '/coin/show', CoinShowHandler);
    ctx.Route('coin_inc', '/coin/inc', CoinIncHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('coin_import', '/coin/import', CoinImportHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('coin_bill', '/coin/bill', CoinBillHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('coin_mall', '/coin/mall', CoinMallHandler);
    ctx.Route('goods_pic', '/goods/:id/pic', GoodsPicHandler);
    ctx.Route('coin_myrecord', '/coin/myrecord', CoinMyRecordHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('coin_exchange', '/coin/exchange/:id', CoinExchangeHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('coin_record', '/coin/record', CoinRecordHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('coin_gift', '/coin/gift', CoinGiftHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('goods_add', '/goods/add', GoodsAddHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('goods_manage', '/goods/manage', GoodsManageHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('goods_edit', '/goods/:id/edit', GoodsEditHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('uname_change', '/uname/change', UnameChangeHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('domain_coin_setting', '/domain/coin', CoinSettingHandler, PRIV.PRIV_SET_PERM);
    ctx.Route('ai_chat_buy', '/ai/chat/buy', AiChatBuyHandler, PRIV.PRIV_USER_PROFILE); 
    ctx.injectUI('DomainManage', 'domain_coin_setting',{family: 'Properties', icon: 'info' }, PRIV.PRIV_SET_PERM);
    ctx.injectUI('UserDropdown', 'coin_bill', { icon: 'bold', displayName: '我的硬币' });
    ctx.i18n.load('zh', {
        coin_show: '展示硬币',
        coin_inc: '发放硬币',
        coin_import: '批量发放硬币',
        coin_bill: '发放记录',
        coin_mall: '兑换商城',
        coin_myrecord: '我的兑换记录',
        coin_exchange: '兑换商品',
        coin_record: '兑换中心',
        coin_gift: '赠送硬币',
        goods_add: '添加商品',
        goods_manage: '管理商品',
        goods_edit: '编辑商品',
        uname_change: '修改用户名',
        domain_coin_setting: '硬币设置',
        ai_chat_buy: '购买AI次数',  
    });

    await db.ensureIndexes(CoinModel.coll,  
        { key: { userId: 1, _id: -1 }, name: 'userId' },  
        { key: { userId: 1, status: 1, _id: -1 }, name: 'userId_status' },  
    );

    await db.ensureIndexes(collFirstAC, {
        key: { domainId: 1, pid: 1, uid: 1, contest: 1 },
        name: 'unique_first_ac',
        unique: true,
    });
}
