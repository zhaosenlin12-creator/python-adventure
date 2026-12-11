# 前后端一次性更新（中文注释版）

适用服务器：`/www/wwwroot/game`（前端）、`/www/wwwroot/game-backend`（后端）。

## 先给结论：谁执行

| 部分 | 推荐身份 | 原因 |
| --- | --- | --- |
| 后端 | `game` | 后端脚本自己处理权限，game 直接跑没问题 |
| 前端 | **root** | 唯一稳定路径：脚本的 root 分支会 chown/chmod 整个目录，并在最后清 Nginx 缓存 |

前端用 `game` **也能跑**，但有两个前提：

1. `/www/wwwroot/game` 下所有文件都必须属于 `game`，否则 `chmod` 会报 `Operation not permitted`
2. 脚本会跳过 Nginx 缓存清理，公网可能还停在旧页面或 502

所以前端统一用 root 跑。脚本内部会自动 `su` 到 game 执行 npm 和 PM2，不存在「用 root 跑 PM2」的问题。

## 为什么前端会反复出现权限问题

三个原因叠在一起：

1. Windows 的 `Compress-Archive` 打的 zip，目录条目没有「目录属性」。Linux 解压时新目录会变成 `644`，没有 `x`，`game` 进不去。
2. `unzip` 用哪个身份跑，解压出来的文件就属于谁。用 root 解压后再用 game 去 `chmod`，必然失败。
3. `post-upload-frontend.sh` 的 game 分支不会清 Nginx 代理缓存，旧的 502 会被继续返回。

对应的解法：

- 解压后立刻 `chown -R game:game` + `chmod -R u+rwX,go+rX`
- 前端整段用 root 跑，不要 root 解压一半再切 game
- 公网异常时清 Nginx 缓存

## 后端一次性更新（game 角色）

```bash
# 切到 game
su - game

# Node / PM2 路径
export PATH=/www/server/nodejs/v20.19.6/bin:$PATH

# 进入后端目录
cd /www/wwwroot/game-backend

# 解压新包，不会覆盖 .env 和 venv
unzip -oq /root/backend-deploy.zip

# 给部署脚本执行权限
chmod +x deploy/*.sh

# 一键部署：备份数据库 -> 安全预检 -> 装依赖 -> 校验 app.main -> 重启 -> 健康检查
bash deploy/post-upload-backend.sh

# 验证
curl -sS http://127.0.0.1:8000/health; echo
```

期望：`{"status":"healthy"}`

## 前端稳定更新流程（root，已在服务器验证）

下面这组命令就是 2026-12-01 在 `game.codebn.cn` 上最终跑通的那组，
最终结果：`3003` 200、公网 200、`/` `/maze3d` `/world` `/editor` `/campaign` 全部 200。

新增的 `post-upload-frontend.sh` 会在启动前自动检查「所有目录是否都有 x 权限」，
发现缺权限会直接报错并停在部署阶段，不会再把 502 带到线上。

```bash
# 确认当前是 root
whoami    # 应输出 root

# 可选：确认磁盘够用（解压约需 1GB 以上）
df -h /www

# Node / PM2 路径
export PATH=/www/server/nodejs/v20.19.6/bin:$PATH

# 进入前端目录
cd /www/wwwroot/game

# 下面假设 zip 在 /root/；如果包已经在 /www/wwwroot/game/，改成 ./game-deploy.zip
# 必须第一步：删旧构建，避免新旧 Next chunk 混在一起（不删会 502）
rm -rf .next

# 解压新包
unzip -oq /root/game-deploy.zip

# 部署脚本执行权限
chmod +x deploy/*.sh

# 关键：把归属和目录 x 权限一次性修正（这一步就是防 502 的核心）
chown -R game:game /www/wwwroot/game
chmod -R u+rwX,go+rX /www/wwwroot/game

# 一键部署：npm ci -> 清缓存 -> 用 game 重启 PM2 -> 校验版本标记 -> 校验 /world 运行时签名
bash deploy/post-upload-frontend.sh

# 验证
curl -sS http://127.0.0.1:3003/build-info.json; echo
curl -sS -o /dev/null -w 'frontend=%{http_code}\n' http://127.0.0.1:3003
```

期望：

```text
{"release":"v20261201-maze3d-immersive-r1",...}
frontend=200
```

## 前端用 game 执行的唯一安全写法

只有从解压开始全程都是 game，并且目录本来就全属于 game，才可以走这段。

```bash
# 切到 game
su - game

# 检查有没有 root 拥有的文件；输出为空才继续
find /www/wwwroot/game ! -user game -print -quit
```

如果上面**有输出**，说明有 root 文件，game 无法修改，必须改用 root 流程。

输出为空时：

```bash
export PATH=/www/server/nodejs/v20.19.6/bin:$PATH
cd /www/wwwroot/game
rm -rf .next
unzip -oq /root/game-deploy.zip
chmod +x deploy/*.sh
chmod -R u+rwX,go+rX /www/wwwroot/game
bash deploy/post-upload-frontend.sh
```

注意：game 分支不会清 Nginx 缓存。公网还是 502 时，用 root 补一刀：

```bash
rm -rf /www/server/nginx/proxy_cache_dir/*
/etc/init.d/nginx reload
```

## 公网验证

```bash
curl -sS -o /dev/null -w 'public=%{http_code}\n' https://game.codebn.cn
curl -sS "https://game.codebn.cn/build-info.json?release=v20261201-maze3d-immersive-r1"; echo

for p in / /maze3d /world /editor /campaign; do
  printf '%s ' "$p"
  curl -s -o /dev/null -w '%{http_code}\n' "https://game.codebn.cn$p"
done
```

期望：全部 200，版本标记是本次发布。

## 本机 200、公网还是 502

```bash
# 用 root 清 Nginx 代理缓存
rm -rf /www/server/nginx/proxy_cache_dir/*
/etc/init.d/nginx reload
```

## 如果已经出现 Permission denied

用 root 修一次，再按上面的流程重跑：

```bash
chown -R game:game /www/wwwroot/game /www/wwwroot/game-backend
chmod -R u+rwX,go+rX /www/wwwroot/game /www/wwwroot/game-backend
command -v setfacl >/dev/null 2>&1 && setfacl -R -b /www/wwwroot/game /www/wwwroot/game-backend || true
```

## 不要做的事

- 不要用 root 解压完，再切 game 去 `chmod` 或 `rm -rf .next`
- 不要跳过 `rm -rf .next`
- 不要跳过 `chmod -R u+rwX,go+rX /www/wwwroot/game`
- 不要让 root 直接 `pm2 start game`，PM2 的 game 进程要由 game 用户启动（脚本已处理）
- 不要把数据库放进 `/www/wwwroot/game-backend`，生产库固定在 `/www/data/game-backend/code_adventure.db`
- 不要在服务器上 `git pull`，按本文件的 zip 流程走
