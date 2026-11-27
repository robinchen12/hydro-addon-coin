import { $, addPage, NamedPage, UserSelectAutoComplete, AssignSelectAutoComplete, Notification, delay, i18n, request, ConfirmDialog, tpl, Socket } from '@hydrooj/ui-default'

addPage(new NamedPage(['coin_inc', 'coin_gift'], () => {
    UserSelectAutoComplete.getOrConstruct($('[name="uidOrName"]'), {
        clearDefaultValue: false,
    });
}));

addPage(new NamedPage(['domain_coin_setting'], () => {
    AssignSelectAutoComplete.getOrConstruct($('[name="coin_targets"]'), {
        multi: true
    });
}));

addPage (new NamedPage('coin_inc', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();

    const $form = $(ev.currentTarget).closest('form');
    try {
      const res = await request.post('', {
        uidOrName: $form.find('[name="uidOrName"]').val(),
        amount: $form.find('[name="amount"]').val(),
        text: $form.find('[name="text"]').val(),
      });
      if (res.url) {
        Notification.success(i18n('硬币发放成功'));
        await delay(1000);
        window.location.href = res.url;
      }
    } catch (e) {
      Notification.error(e.message);
    }
  });
}));

addPage (new NamedPage('coin_import', () => {
  async function post(draft) {
    try {
      const res = await request.post('', {
        coins: $('[name="coins"]').val(),
        draft,
      });
      if (!draft) {
        if (res.url) window.location.href = res.url;
        else if (res.error) throw new Error(res.error?.message || res.error);
        else {
          Notification.success(i18n('Updated {0} coin records.', res.coins.length));
          await delay(2000);
          window.location.reload();
        }
      } else {
        $('[name="messages"]').text(res.messages.join('\n'));
      }
    } catch (e) {
      Notification.error(e.message);
    }
  }

  $('[name="preview"]').on('click', () => post(true));
  $('[name="submit"]').on('click', () => post(false));
}));

addPage(new NamedPage(['goods_add', 'goods_edit'], () => {  
  // goods_add: 点击 Add 按钮（没有 name="operation" 属性的 submit 按钮）  
  $(document).on('click', '[type="submit"]:not([name="operation"])', async (ev) => {  
    if ($('html').attr('data-page') !== 'goods_add') return;  
    ev.preventDefault();  
  
    const $form = $(ev.currentTarget).closest('form');  
    try {  
      const formData = new FormData();  
      formData.append('name', $form.find('[name="name"]').val() as string);  
      formData.append('price', $form.find('[name="price"]').val() as string);  
      formData.append('num', $form.find('[name="num"]').val() as string);  
      formData.append('desc', $form.find('[name="desc"]').val() as string);
      const fileInput = $form.find('[name="pic"]')[0] as HTMLInputElement;  
      if (fileInput?.files?.[0]) {  
        formData.append('pic', fileInput.files[0]);  
      }  
      const res = await fetch(window.location.href, {  
        method: 'POST',  
        body: formData,  
        headers: {  
          'x-csrf-token': UiContext.csrfToken,  
          'accept': 'application/json',  
        },  
      }).then(r => r.json());  
      if (res.error) throw new Error(res.error.message || res.error);  
      if (res.success) {  
        Notification.success(i18n('添加商品成功'));  
        await delay(1000);  
        window.location.reload();  
      }  
    } catch (e) {  
      Notification.error(e.message);  
    }  
  });  
  
  // goods_edit: 点击 Update 按钮  
  $(document).on('click', '[name="operation"][value="update"]', async (ev) => {  
    ev.preventDefault();  
  
    const $form = $(ev.currentTarget).closest('form');  
    try {  
      const formData = new FormData();  
      formData.append('operation', 'update');  
      formData.append('id', $form.find('[name="id"]').val() as string);  
      formData.append('name', $form.find('[name="name"]').val() as string);  
      formData.append('price', $form.find('[name="price"]').val() as string);  
      formData.append('num', $form.find('[name="num"]').val() as string);  
      formData.append('desc', $form.find('[name="desc"]').val() as string);
      const fileInput = $form.find('[name="pic"]')[0] as HTMLInputElement;  
      if (fileInput?.files?.[0]) {  
        formData.append('pic', fileInput.files[0]);  
      }  
      const res = await fetch(window.location.href, {  
        method: 'POST',  
        body: formData,  
        headers: {  
          'x-csrf-token': UiContext.csrfToken,  
          'accept': 'application/json',  
        },  
      }).then(r => r.json());  
      if (res.error) throw new Error(res.error.message || res.error);  
      if (res.url) {  
        window.location.href = res.url;  
      }  
    } catch (e) {  
      Notification.error(e.message);  
    }  
  });  
  
  // goods_edit: 删除图片  
  $(document).on('click', '[name="operation"][value="deletePic"]', async (ev) => {  
    ev.preventDefault();  
    const message = '确认删除商品图片吗？';  
    const action = await new ConfirmDialog({  
        $body: tpl`  
            <div class="typo">  
                <p>${i18n(message)}</p>  
            </div>`,  
    }).open();  
    if (action !== 'yes') return;  
  
    const $form = $(ev.currentTarget).closest('form');  
    try {  
      const res = await request.post('', {  
        operation: 'deletePic',  
        id: $form.find('[name="id"]').val(),  
      });  
      if (res.url) {  
        window.location.href = res.url;  
      } else {  
        window.location.reload();  
      }  
    } catch (e) {  
      Notification.error(e.message);  
    }  
  });  
  
  // goods_edit: 删除商品  
  $(document).on('click', '[name="operation"][value="delete"]', async (ev) => {  
    ev.preventDefault();  
    const message = '确认删除此商品吗？删除后将无法恢复。';  
    const action = await new ConfirmDialog({  
        $body: tpl`  
            <div class="typo">  
                <p>${i18n(message)}</p>  
            </div>`,  
    }).open();  
    if (action !== 'yes') return;  
  
    const $form = $(ev.currentTarget).closest('form');  
    try {  
      const res = await request.post('', {  
        operation: 'delete',  
        id: $form.find('[name="id"]').val(),  
      });  
      if (res.url) {  
        window.location.href = res.url;  
      }  
    } catch (e) {  
        Notification.error(e.message);  
    }  
  });  
}));

addPage (new NamedPage('coin_exchange', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();

    const $form = $(ev.currentTarget).closest('form');
    try {
      const res = await request.post('', {
        id: $form.find('[name="id"]').val(),
        num: $form.find('[name="num"]').val(),
      });
      if (res.url) {
        Notification.success(i18n('兑换商品成功'));
        await delay(1000);
        window.location.href = res.url;  
      }
    } catch (e) {
      Notification.error(e.message);
    }
  });
}));

addPage(new NamedPage('coin_myrecord', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();
    const message = '确认取消此订单吗？订单取消成功后，硬币将返还至你的账户。';
    const action = await new ConfirmDialog({
        $body: tpl`
            <div class="typo">
                <p>${i18n(message)}</p>
            </div>`,
    }).open();
    if (action !== 'yes') return;

    const $form = $(ev.currentTarget).closest('form'); 
    try {
        const res = await request.post('', {
          id: $form.find('[name="id"]').val(),
        });
      if (res.success) {
        Notification.success(i18n('取消订单成功'));
        await delay(1000);
        window.location.reload();
      }
    } catch (e) {
        Notification.error(e.message);
    }
  });
}));

addPage(new NamedPage('coin_record', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();
    const message = '确定要兑换该订单？';
    const action = await new ConfirmDialog({
        $body: tpl`
            <div class="typo">
                <p>${i18n(message)}</p>
            </div>`,
    }).open();
    if (action !== 'yes') return;

    const $form = $(ev.currentTarget).closest('form'); 
    try {
        const res = await request.post('', {
          id: $form.find('[name="id"]').val(),
        });
      if (res.success) {
        Notification.success(i18n('兑换成功'));
        await delay(1000);
        window.location.reload();
      }
    } catch (e) {
        Notification.error(e.message);
    }
  });
}));

addPage (new NamedPage('coin_gift', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();

    const $form = $(ev.currentTarget).closest('form');
    try {
      const res = await request.post('', {
        password: $form.find('[name="password"]').val(),
        uidOrName: $form.find('[name="uidOrName"]').val(),
        amount: $form.find('[name="amount"]').val(),
      });
      if (res.success) {
        Notification.success(i18n('赠送硬币成功'));
        await delay(1000);
        window.location.reload(); 
      }
    } catch (e) {
      Notification.error(e.message);
    }
  });
}));

addPage (new NamedPage('uname_change', () => {
  $(document).on('click', '[type="submit"]', async (ev) => {
    ev.preventDefault();

    const $form = $(ev.currentTarget).closest('form');
    const operation = $(ev.currentTarget).attr('value');
    try {
      const res = await request.post('', {
        operation: operation,
        password: $form.find('[name="password"]').val(),
        uidOrName: $form.find('[name="uidOrName"]').val(),
        newUname: $form.find('[name="newUname"]').val(),
      });
      if (res.url) {
        Notification.success(i18n('修改用户名成功'));
        await delay(1000);
        window.location.href = res.url;
      }
    } catch (e) {
      Notification.error(e.message);
    }
  });
}));

addPage(new NamedPage('record_detail', () => {
    if (!UiContext.socketUrl || !UiContext.rdoc) return;
    if (!UiContext.coinEnabled) return;

    const rdoc = UiContext.rdoc;
    const coinAmount = UiContext.coinAmount || 2;
    const hasAC = UiContext.coinHasAC;
    const sock = new Socket(UiContext.ws_prefix + UiContext.socketUrl, false, true);

    sock.onmessage = (_, data) => {
        const msg = JSON.parse(data);
        const msgStatus = msg.status || msg.rdoc?.status;
        if (msgStatus === undefined) return;
        // 状态变为AC，且之前没有AC过该题，且是当前用户的记录
        if (msgStatus === 1 && rdoc.status !== 1 && rdoc.uid === UserContext._id && !hasAC) {  
            Notification.success(`恭喜！首次AC，获得 ${coinAmount} 个硬币！`);  
        }  
    };  
  
    return () => sock.close();  
}));

addPage(new NamedPage('ai_chat_buy', () => {  
  $(document).on('submit', '#buy-form', async (ev) => {  
    ev.preventDefault();  
  
    const count = parseInt($('#count-input').val()) || 0;  
    if (count <= 0) {  
      Notification.error('请输入有效的次数');  
      return;  
    }  
  
    // 从表单的 data 属性获取 pricePer10  
    const pricePer10 = parseInt($('#buy-form').data('price-per-10')) || 10;  
    const price = Math.ceil(count / 10) * pricePer10;  
  
    // 显示确认对话框  
    const action = await new ConfirmDialog({  
      $body: tpl`  
        <div class="typo">  
          <p>确认购买 AI 聊天次数吗？</p>  
          <p><strong>购买次数：</strong>${count} 次</p>  
          <p><strong>所需硬币：</strong>${price} 币</p>  
          <p style="color: #666; font-size: 12px;">* 价格按每10次 ${pricePer10} 币计算，不足10次按10次计算</p>  
        </div>`,  
    }).open();  
  
    if (action !== 'yes') return;  
  
    try {  
      const res = await request.post('', { count });  
      if (res.success) {  
        Notification.success(i18n('购买成功'));  
        await delay(1000);  
        window.location.reload();  
      }  
    } catch (e) {  
      Notification.error(e.message);  
    }  
  });  
}));

//添加修改用户名的按钮
addPage(new NamedPage('home_account', () => {
  $('.section__title#setting_info').closest('.section__header')
    .append('<div class="section__tools"><a class="button rounded" href="../../uname/change">修改用户名</a></div>');
}));