"""开发服务守护进程。

解决两件事：

1. **服务不会被关窗口带走。** 之前 ``start-dev.ps1`` 用
   ``Start-Process cmd.exe /c ...`` 拉服务，子进程和启动它的控制台共享
   同一个 console，用户把窗口一关（或者 ``start-all.bat`` 那个黑框消失），
   服务就跟着没了，而且日志里连一行报错都没有——就是这么"启动着启动着就没了"。
   现在守护进程用 ``pythonw.exe`` 跑（GUI 子系统，没有 console），对
   console 关闭事件免疫；两个服务再各自用 ``DETACHED_PROCESS`` 拉起来，
   彻底独立于任何窗口。

2. **服务挂了会自动拉起。** 每 2 秒检查一次，进程没了就重新启动（带冷却，
   不会疯狂重启）。

用法（一般不用手敲，``launch.ps1`` / ``start-dev.ps1`` 会自动调）：

    python scripts/dev_supervisor.py             # 前台跑，按 Ctrl+C 结束
    pythonw scripts/dev_supervisor.py            # 后台跑
    python scripts/dev_supervisor.py --stop      # 停掉守护进程和它拉的服务
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEV_DIR = ROOT / ".dev"
BACKEND_DIR = ROOT / "backend"

STATUS_FILE = DEV_DIR / "status.json"
SUPERVISOR_PID_FILE = DEV_DIR / "supervisor.pid"
STOP_FILE = DEV_DIR / "stop"

IS_WINDOWS = os.name == "nt"


def _detached_flags() -> int:
    """让子进程彻底脱离当前 console。"""
    if not IS_WINDOWS:
        return 0
    # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    return 0x00000008 | 0x00000200


def _service_specs(only: set[str] | None = None) -> dict[str, dict]:
    backend_python = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
    next_bin = ROOT / "node_modules" / "next" / "dist" / "bin" / "next"
    node = shutil.which("node")

    specs: dict[str, dict] = {
        "backend": {
            "command": [
                str(backend_python),
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
                # 改了后端代码自动重载，不用重启整个服务
                "--reload",
                "--reload-dir",
                str(BACKEND_DIR),
            ],
            "cwd": str(BACKEND_DIR),
            "log": str(ROOT / "backend-dev.log"),
            "err_log": str(ROOT / "backend-dev.err.log"),
            "env": {"PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"},
            "port": 8000,
        },
        "frontend": {
            "command": [node or "node", str(next_bin), "dev"],
            "cwd": str(ROOT),
            "log": str(ROOT / "frontend-dev.log"),
            "err_log": str(ROOT / "frontend-dev.err.log"),
            "env": {"NODE_ENV": "development"},
            "port": 3000,
        },
    }
    if only:
        specs = {name: spec for name, spec in specs.items() if name in only}
    return specs


def _kill_tree(pid: int) -> None:
    """连同子进程一起结束（next dev 会再拉一个 node 子进程）。"""
    if pid <= 0:
        return
    try:
        if IS_WINDOWS:
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                capture_output=True,
                timeout=20,
                creationflags=_detached_flags(),
            )
        else:
            os.killpg(os.getpgid(pid), signal.SIGTERM)
    except Exception:
        pass


class Supervisor:
    def __init__(self, only: set[str] | None = None) -> None:
        self.specs = _service_specs(only)
        self.processes: dict[str, subprocess.Popen] = {}
        self.restart_at: dict[str, float] = {}
        self.restart_count: dict[str, int] = {}
        self.running = True

    def _log(self, message: str) -> None:
        line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {message}"
        try:
            # stdout 只用 ASCII：Windows 控制台默认 GBK，中文在这里会变乱码
            print(line.encode("ascii", "replace").decode("ascii"), flush=True)
        except Exception:
            pass
        try:
            with open(DEV_DIR / "supervisor.log", "a", encoding="utf-8") as handle:
                handle.write(line + "\n")
        except OSError:
            pass

    def _spawn(self, name: str, spec: dict) -> None:
        port = spec.get("port")
        if port and _port_busy(port):
            # 端口已经被别的进程占了（可能是手动起的），别抢
            self._log(f"[{name}] 端口 {port} 已被占用，跳过启动")
            self.processes.pop(name, None)
            return
        env = dict(os.environ)
        env.update(spec.get("env") or {})
        out = open(spec["log"], "ab", buffering=0)
        err = open(spec["err_log"], "ab", buffering=0)
        try:
            process = subprocess.Popen(
                spec["command"],
                cwd=spec["cwd"],
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=err,
                creationflags=_detached_flags(),
            )
        except OSError as error:
            self._log(f"[{name}] 启动失败: {error}")
            return
        finally:
            for handle in (out, err):
                try:
                    handle.close()
                except Exception:
                    pass
        self.processes[name] = process
        self.restart_count[name] = 0
        self._log(f"[{name}] 已启动 (pid {process.pid})")

    def _ensure(self, name: str, spec: dict) -> None:
        process = self.processes.get(name)
        if process is not None and process.poll() is None:
            return
        if process is not None:
            self._log(f"[{name}] 进程退出 (code {process.returncode})，准备重启")
            self.restart_count[name] = self.restart_count.get(name, 0) + 1
        now = time.time()
        if now < self.restart_at.get(name, 0.0):
            return
        # 崩得飞快就等一会儿再拉，别把 CPU 跑满
        backoff = min(30.0, 2.0 * max(1, self.restart_count.get(name, 0)))
        self.restart_at[name] = now + backoff
        self._spawn(name, spec)

    def _write_status(self) -> None:
        payload = {
            "supervisor_pid": os.getpid(),
            "updated_at": time.time(),
            "services": {
                name: {
                    "pid": process.pid,
                    "alive": process.poll() is None,
                    "restarts": self.restart_count.get(name, 0),
                }
                for name, process in self.processes.items()
            },
        }
        try:
            DEV_DIR.mkdir(parents=True, exist_ok=True)
            tmp = STATUS_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(STATUS_FILE)
        except OSError:
            pass

    def stop(self, *_args) -> None:
        self.running = False

    def shutdown(self) -> None:
        self._log("停止服务…")
        for name, process in list(self.processes.items()):
            if process.poll() is None:
                _kill_tree(process.pid)
                self._log(f"[{name}] 已结束 (pid {process.pid})")
        self.processes.clear()
        for path in (SUPERVISOR_PID_FILE, STATUS_FILE):
            try:
                path.unlink()
            except OSError:
                pass

    def run(self) -> int:
        DEV_DIR.mkdir(parents=True, exist_ok=True)
        try:
            STOP_FILE.unlink()
        except OSError:
            pass
        SUPERVISOR_PID_FILE.write_text(str(os.getpid()), encoding="utf-8")

        for signal_name in ("SIGTERM", "SIGINT", "SIGBREAK"):
            number = getattr(signal, signal_name, None)
            if number is not None:
                try:
                    signal.signal(number, self.stop)
                except (ValueError, OSError):
                    pass

        self._log(f"守护进程启动 (pid {os.getpid()})")
        for name, spec in self.specs.items():
            self._spawn(name, spec)

        try:
            while self.running:
                if STOP_FILE.exists():
                    self._log("收到停止标记")
                    break
                for name, spec in self.specs.items():
                    self._ensure(name, spec)
                self._write_status()
                time.sleep(2.0)
        finally:
            self.shutdown()
        return 0


def _read_pid(path: Path) -> int | None:
    try:
        return int(path.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return None


def _port_busy(port: int) -> bool:
    """端口上已经有东西在监听。"""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.6):
            return True
    except OSError:
        return False


def _alive(pid: int | None) -> bool:
    if not pid or pid <= 0:
        return False
    if IS_WINDOWS:
        try:
            import ctypes

            handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
            if not handle:
                return False
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        except Exception:
            return False
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def _kill_port(port: int) -> None:
    """结束占着端口的进程（守护进程之外的漏网之鱼）。"""
    if not IS_WINDOWS:
        return
    try:
        result = subprocess.run(
            ["netstat", "-ano", "-p", "TCP"],
            capture_output=True,
            text=True,
            timeout=20,
            creationflags=_detached_flags(),
        )
    except Exception:
        return
    for line in (result.stdout or "").splitlines():
        if f":{port}" not in line or "LISTENING" not in line.upper():
            continue
        parts = line.split()
        if len(parts) < 5:
            continue
        try:
            pid = int(parts[-1])
        except ValueError:
            continue
        print(f"killed pid {pid} holding port {port}")
        _kill_tree(pid)


def stop_all() -> int:
    """停掉守护进程和它拉起来的服务。"""
    pid = _read_pid(SUPERVISOR_PID_FILE)
    if _alive(pid):
        try:
            STOP_FILE.write_text("stop", encoding="utf-8")
        except OSError:
            pass
        _kill_tree(pid or 0)
        print(f"supervisor stopped (pid {pid})")
    else:
        print("supervisor was not running")
        try:
            STOP_FILE.unlink()
        except OSError:
            pass

    for port in (8000, 3000):
        _kill_port(port)
    try:
        SUPERVISOR_PID_FILE.unlink()
    except OSError:
        pass
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="开发服务守护进程")
    parser.add_argument("--stop", action="store_true", help="停掉守护进程和它拉的服务")
    parser.add_argument("--backend-only", action="store_true")
    parser.add_argument("--frontend-only", action="store_true")
    args = parser.parse_args(argv)

    if args.stop:
        return stop_all()

    only: set[str] | None = None
    if args.backend_only:
        only = {"backend"}
    elif args.frontend_only:
        only = {"frontend"}

    backend_python = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
    if not backend_python.is_file() and (only is None or "backend" in only):
        print("backend .venv not found, create it first", file=sys.stderr)
        return 1

    return Supervisor(only).run()


if __name__ == "__main__":
    raise SystemExit(main())
