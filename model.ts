import { db, UserModel } from 'hydrooj';

const collcoin = db.collection('coin');
const collgoods = db.collection('goods');
const collFirstAC = db.collection('coin.first_ac');

interface Coin {
    _id: ObjectId;
    userId: number;
    rootId: number;
    amount: number;
    text: string;
    status: number;
}

interface Goods {
    _id: number;
    name: string;
    price: number;
    num: number;
    pic?: string;
    desc?: string;
}

interface FirstAC {  
    _id: ObjectId;  
    domainId: string;  
    pid: number;  
    uid: number;  
    contest: ObjectId | null;  
    createdAt: Date;  
}

declare module 'hydrooj' {
    interface Model {
        coin: typeof CoinModel;
        goods: typeof GoodsModel;
    }
    interface Collections {
        coin: Coin;
        goods: Goods;
        'coin.first_ac': FirstAC;
    }
}

class CoinModel {
    static coll = collcoin;

    // 原子扣减余额（不写流水）  只有 coin_now >= amount 时才扣减，返回是否成功
    static async deduct(userId: number, amount: number): Promise<boolean> {
        const result = await UserModel.coll.findOneAndUpdate(
            { _id: userId, coin_now: { $gte: amount } },
            { $inc: { coin_now: -amount } },
        );
        if (!result) return false;
        // inc 0 不改数据库值，但会使 HydroOJ 用户缓存失效
        await UserModel.inc(userId, 'coin_now', 0);
        return true;
    }

    // 仅插入流水记录（不动余额）
    static async record(userId: number, rootId: number, amount: number, text: string, status?: number): Promise<void> {
        await CoinModel.coll.insertOne({
            userId, rootId, amount, text,
            ...(status !== undefined && { status }),
        });
    }

    static async inc(userId: number, rootId: number, amount: number, text: string, status?: number) {
        await CoinModel.record(userId, rootId, amount, text, status);
        await UserModel.inc(userId, 'coin_now', amount);
        if (amount > 0 ) {
            await UserModel.inc(userId, 'coin_all', amount);
        }
    }

    // 原子扣减 + 写流水（适用于单步操作，如改名扣费）
    static async decr(userId: number, rootId: number, amount: number, text: string, status?: number): Promise<boolean> {
        if (!await CoinModel.deduct(userId, amount)) return false;
        await CoinModel.record(userId, rootId, -amount, text, status);
        return true;
    }

    // 赠送：原子扣发送方 + 写双方流水 + 加接收方余额
    static async transfer(fromId: number, toId: number, amount: number, textFrom: string, textTo: string): Promise<boolean> {
        if (!await CoinModel.deduct(fromId, amount)) return false;
        await CoinModel.record(fromId, toId, -amount, textFrom);
        await CoinModel.record(toId, fromId, amount, textTo);
        await UserModel.inc(toId, 'coin_now', amount);
        return true;
    }

    static async getUserBill(userId: number) {
        const query = userId === 0 ? {} : { userId };
        return CoinModel.coll.find(query).sort({ _id: -1 });
    }

    static async getUserRecord(userId: number, statusFilter?: number) {  
        const query: any = {};  
        if (typeof statusFilter === 'number') {  
            query.status = statusFilter === 0 ? 0 : { $gte: 1 };  
        } else {  
            query.status = { $gte: 0 };  
        }  
        if (userId !== 0) {  
            query.userId = userId;  
        }  
        return CoinModel.coll.find(query).sort({ _id: -1 });  
    }

    static async getBill(billId: ObjectId): Promise<Coin> {
        return CoinModel.coll.findOne({ _id: billId });
    }

    static async deleteBill(billId: ObjectId): Promise<number> {
        const result = await CoinModel.coll.deleteOne({ _id: billId });
        return result.deletedCount;
    }

    static async updateBill(id: ObjectId, update: Partial<Coin>): Promise<number> {  
        const result = await CoinModel.coll.updateOne({ _id: id }, { $set: update });  
        return result.modifiedCount;
    }

    static async cancelBill(id: ObjectId) {  
        return CoinModel.coll.findOneAndUpdate(  
            { _id: id, status: { $gte: 1 } },  
            { $set: { status: -1 } },  
        );  
    }
}

class GoodsModel {
    static coll = collgoods;

    static async add(name: string, price: number, num: number, desc?: string, goodsId?: number) {
        if (typeof goodsId !== 'number') {
            const [goods] = await GoodsModel.coll.find({}).sort({ _id: -1 }).limit(1).toArray();
            goodsId = Math.max((goods?._id || 0) + 1, 1);
        }
        const result = await GoodsModel.coll.insertOne({  
            _id: goodsId,  
            name,  
            price,  
            num, 
            ...(desc && {desc}), 
        });
        return result.insertedId;
    }

    static async getMulti() {
        return GoodsModel.coll.find({});
    }

    static async get(goodsId: number): Promise<Goods> {
        return GoodsModel.coll.findOne({ _id: goodsId });
    }

    static async edit(goodsId: number, name: string, price: number, num: number, desc?: string): Promise<number> {
        const result = await GoodsModel.coll.updateOne(
            { _id: goodsId },
            { $set: { name, price, num, ...(desc !== undefined && { desc }) } }
        );
        return result.modifiedCount;
    }

    static async setPic(goodsId: number, pic: string | null): Promise<number> {
        if (pic) {
            const result = await GoodsModel.coll.updateOne(
                { _id: goodsId },
                { $set: { pic } }
            );
            return result.modifiedCount;
        }
        const result = await GoodsModel.coll.updateOne(
            { _id: goodsId },
            { $unset: { pic: '' } }
        );
        return result.modifiedCount;
    }

    static async delete(goodsId: number): Promise<number> {
        const result = await GoodsModel.coll.deleteOne({ _id: goodsId });
        return result.deletedCount;
    }

    static async updateStock(goodsId: number, num: number) {
        const filter: Filter<Goods> = { _id: goodsId };
        if (num < 0) {
            filter.num = { $gte: -num };
        }
        const result = await GoodsModel.coll.findOneAndUpdate(
            filter,
            { $inc: { num } },
        );
        return result;
    }
}

global.Hydro.model.coin = CoinModel;
global.Hydro.model.goods = GoodsModel;

export { CoinModel, GoodsModel, collFirstAC };