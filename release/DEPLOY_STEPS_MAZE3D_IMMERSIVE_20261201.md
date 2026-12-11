# 2026-12-01 3D 编程迷宫与沉浸式更新 部署说明

版本标记：`v20261201-maze3d-immersive-r1`

## 最快方式：一键脚本

包里的 `deploy-on-server.sh` 会按顺序做完全部事情：校验包 → 备份数据库 → 部署后端 →
健康检查 → 部署前端 → 校验版本标记和 `/world` 运行时 → 最终路由检查。

1. 用宝塔文件管理把 `game-deploy.zip` 和 `backend-deploy.zip` 上传到 `/root/`
   （或者直接把外层 `server-update-maze3d-immersive-20261201.zip` 上传到 `/root/`，脚本会自动解开）
2. 把 `deploy-on-server.sh` 也上传到 `/root/`
3. 宝塔终端执行：

```bash
bash /root/deploy-on-server.sh
```

如果包不在 `/root/`，指定目录即可：

```bash
PKG_DIR=/www/wwwroot bash /root/deploy-on-server.sh
```

脚本任何一步失败都会打印失败步骤和行号，修复后直接重新执行同一条命令即可。

下面是手动步骤，方便排查问题或需要单独重跑某一段时使用。

本次更新包包含：

- `game-deploy.zip`：前端包（Next.js 构建产物、`/maze3d`、迷宫静态资源、部署脚本）
- `backend-deploy.zip`：后端包（FastAPI 代码与安全部署脚本，含 `maze_clear` 金币来源）
- `SHA256SUMS.txt`：两个包的校验值

## 包校验

本地构建得到的 SHA256：

```text
4b9ed1b0574d283952f3fa75fb6564065b412c9149f7600c13439d32d2d542f6  game-deploy.zip
7fd2c4f01375b23919dc1d98a60d64457acdef7b9a3ad000cc22e5c3fc161b44  backend-deploy.zip
```

服务器上先核对：

```bash
cd /root
sha256sum game-deploy.zip backend-deploy.zip
cat SHA256SUMS.txt
```

## 重要安全要求

- 后端更新前必须备份服务器数据库。
- 不要覆盖服务器的 `/www/data/game-backend/code_adventure.db`。
- 后端包已排除 `.env`、数据库文件、日志、缓存、虚拟环境和测试数据库。
- 服务器上的 `.env`、密钥继续使用现有配置，不在部署包内。

## 后端更新（先做后端）

上传 `backend-deploy.zip` 到 `/www/wwwroot/game-backend/`，然后以 root 执行：

```bash
cd /www/wwwroot/game-backend
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/www/server/nodejs/v20.19.6/bin

/usr/bin/unzip -oq backend-deploy.zip
/bin/chmod +x deploy/*.sh
/bin/mkdir -p /www/data/game-backend /www/backups/game-backend /www/wwwlogs
/bin/chown -R game:game /www/wwwroot/game-backend /www/data/game-backend /www/backups/game-backend
su - game
```

再以 `game` 执行：

```bash
cd /www/wwwroot/game-backend
export PATH=/www/server/nodejs/v20.19.6/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

/bin/bash deploy/post-upload-backend.sh
```

验证：

```bash
curl -fsS http://127.0.0.1:8000/health

./venv/bin/python - <<'PY'
from app.core.config import settings
print(settings.DATABASE_URL)
PY
```

期望：

```text
{"status":"healthy"}
sqlite:////www/data/game-backend/code_adventure.db
```

## 前端更新（以 root 执行部署脚本）

上传 `game-deploy.zip` 到 `/www/wwwroot/game/`，然后以 root 执行。

注意：必须先删掉旧 `.next` 再解压，否则旧的 Next.js chunk 可能残留。

```bash
cd /www/wwwroot/game
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/www/server/nodejs/v20.19.6/bin

/bin/rm -rf .next
/usr/bin/unzip -oq game-deploy.zip
/bin/chmod +x deploy/*.sh
/bin/bash deploy/post-upload-frontend.sh
```

脚本会做这些事：

- 修复 `.next` 权限
- `npm ci --omit=dev`
- 清理缓存
- 以 `game` 用户重启 PM2 `game`（`--max-memory-restart 512M`）
- 校验 `http://127.0.0.1:3003/build-info.json?release=v20261201-maze3d-immersive-r1`
- 校验 `/world` chunk 图中包含 `player-collision-bottom-aligned-v1`
- 清理 Nginx 代理缓存并 reload

如果解压后提示权限错误，用 root 再跑一次同一个脚本即可：

```bash
cd /www/wwwroot/game
/bin/chown -R game:game /www/wwwroot/game
/bin/chmod -R u+rwX,go+rX /www/wwwroot/game/.next
/bin/bash deploy/post-upload-frontend.sh
```

## 更新后验证

```bash
export PATH=/www/server/nodejs/v20.19.6/bin:$PATH
pm2 list
pm2 logs game --lines 50
pm2 logs game-backend --lines 50

curl -fsS http://127.0.0.1:3003/build-info.json
curl -fsS http://127.0.0.1:8000/health
```

浏览器访问 <https://game.codebn.cn>，重点检查：

- 首页能看到「3D 编程迷宫」卡片，点进去是 `/maze3d`
- 迷宫难度卡片显示「入门题 / 进阶题 / 挑战题」
- 「经典关卡 / 每日一图」能切换，进关后 HUD 上有「每日」标记
- 代码面板能写、能放大编辑、点指令能插入
- 撞陷阱门能答题，通关后结算页显示学习信息和站内奖励
- 从开放世界（`/world`）的迷宫传送门进入，返回键能回岛上
- 创意工坊：测试 → 通关 → 退出，连续两轮都能一次回到编辑器
- `/campaign`、`/editor`、`/code-research` 的加载态只显示「加载资源中」

## 回滚

保留上一轮 `game-deploy.zip` / `backend-deploy.zip`，按同样步骤重新解压并跑脚本即可。
数据库不需要回滚，本轮没有表结构变更。
