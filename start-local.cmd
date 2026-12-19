@echo off
setlocal
cd /d "%~dp0" || exit /b 1
py -3 -B -c "from pathlib import Path; exec(Path('start-local.cmd').read_text(encoding='ascii').split('# Launcher\n',1)[1])" %*
if errorlevel 1 (
    if /i not "%~1"=="--check" pause
    exit /b 1
)
exit /b 0

# Launcher
import json, socket, subprocess, sys, time, urllib.request, webbrowser

xampp = Path(r'D:\games\xampp')
php = xampp / 'php/php.exe'
mysql = xampp / 'mysql/bin/mysqld.exe'
ini = mysql.with_name('my.ini')
host = '127.0.0.1'

def listening(port):
    with socket.socket() as s:
        s.settimeout(.3)
        return s.connect_ex((host, port)) == 0

def main():
    if not listening(3306):
        print('Starting XAMPP MariaDB...')
        db = subprocess.Popen([mysql, f'--defaults-file={ini}', '--standalone',
                               '--bind-address=127.0.0.1'], cwd=xampp,
                              creationflags=subprocess.CREATE_NO_WINDOW)
        for _ in range(120):
            if db.poll() is not None:
                raise RuntimeError('MariaDB failed to start. Check the XAMPP MySQL log.')
            if listening(3306):
                break
            time.sleep(.25)
        else:
            raise RuntimeError('MariaDB startup timed out.')
    port = next(p for p in range(8090, 8100) if not listening(p))
    url = f'http://{host}:{port}/'
    admin = None
    server = subprocess.Popen([php, '-S', f'{host}:{port}'])
    try:
        for _ in range(60):
            time.sleep(.2)
            if server.poll() is not None:
                raise RuntimeError('PHP stopped unexpectedly.')
            if listening(port):
                break
        with urllib.request.urlopen(url + 'api/products.php', timeout=10) as response:
            print('Database connected. Products:', json.load(response)['count'])
        with urllib.request.urlopen(url, timeout=5) as response:
            print(url, response.status)
        admin_dir = xampp / 'phpMyAdmin'
        admin_port = next(p for p in range(8100, 8110) if not listening(p))
        admin_url = f'http://{host}:{admin_port}/index.php?route=/database/structure&db=ec_shop'
        admin = subprocess.Popen([php, '-S', f'{host}:{admin_port}'], cwd=admin_dir)
        for _ in range(60):
            time.sleep(.2)
            if admin.poll() is not None:
                raise RuntimeError('phpMyAdmin stopped unexpectedly.')
            if listening(admin_port):
                break
        with urllib.request.urlopen(admin_url, timeout=15) as response:
            page = response.read()
            if b'phpMyAdmin' not in page or b'ec_shop' not in page:
                raise RuntimeError('Could not load ec_shop in phpMyAdmin.')
            print('phpMyAdmin:', response.status, admin_url)
        if '--check' in sys.argv:
            return
        print('Press Ctrl+C to stop PHP. MariaDB stays available in XAMPP.')
        webbrowser.open(url)
        webbrowser.open_new_tab(admin_url)
        server.wait()
    finally:
        if admin is not None and admin.poll() is None:
            admin.terminate()
            admin.wait()
        if server.poll() is None:
            server.terminate()
            server.wait()

try:
    main()
except KeyboardInterrupt:
    pass
