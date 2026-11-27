# 硬币系统

> coin 0.0.1 · HydroOJ 插件

硬币系统（发放/商城/兑换/改名/赠币）

## 演示视频

> 视频正在制作中，完成后会放在本仓库 Release 的 `video` 标签下。

## 功能

- 硬币系统（发放/商城/兑换/改名/赠币）

## 路由

`/coin/*`、`/goods/*`、`/domain/coin`、`/uname/change`

## 安装

```bash
# 1. 放进 Hydro 的 addons 目录
git clone https://github.com/<your-name>/hydro-addon-coin.git /root/.hydro/addons/coin

# 2. 登记到 /root/.hydro/addon.json 的 addons 数组
#    形如 "/root/.hydro/addons/coin"

# 3. 重启
pm2 restart hydrooj
```

## 配置

安装后在「控制面板 → 系统设置」中搜索 `coin` 对应的配置项。部分插件需要先安装同站点的其他插件（如宠物/课程依赖硬币系统），请按「功能」一节说明准备。

## 兼容

- HydroOJ 5.x Community
- Node.js 18+

## License

MIT，详见 [LICENSE](./LICENSE)

## 致谢

本项目基于 QLUOJ 社区插件 二次开发，原作品版权归原作者所有。
