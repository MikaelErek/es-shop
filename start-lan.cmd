@echo off
setlocal
cd /d "%~dp0" || exit /b 1
py -3 -B -c "from pathlib import Path; exec(Path('start-lan.cmd').read_text(encoding='utf8').split('# Launcher\n',1)[1])" %*
if errorlevel 1 (
    if /i not "%~1"=="--check" pause
    exit /b 1
)
exit /b 0

# Launcher
import ipaddress, json, socket, subprocess, sys, tempfile, time, urllib.request, urllib.error

xampp = Path(r'D:\games\xampp')
php = xampp / 'php/php.exe'
mysql = xampp / 'mysql/bin/mysqld.exe'
http = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def choose_network():
    command = """
    Get-NetAdapter -Physical | Where-Object Status -eq Up | ForEach-Object {
        Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $_.ifIndex |
        Where-Object AddressState -eq Preferred |
        ForEach-Object { "$($_.IPAddress)/$($_.PrefixLength)" }
    }"""
    addresses = subprocess.check_output(['powershell.exe','-NoProfile','-Command',command])
    networks = [ipaddress.ip_interface(line) for line in addresses.decode('ascii').split()]
    private = [ipaddress.ip_network(c) for c in ('192.168.0.0/16','172.16.0.0/12','10.0.0.0/8')]
    choices = [a for a in networks if any(a.network.subnet_of(n) for n in private)]
    if not choices:
        raise RuntimeError('Не найден локальный IPv4. Проверьте Wi-Fi или Ethernet.')
    if len(choices) == 1 or '--check' in sys.argv:
        return choices[0]
    for i, a in enumerate(choices, 1):
        print(i, a)
    return dict(enumerate(choices, 1))[int(input('Выберите номер сети: '))]

def db_ready():
    with socket.socket() as s:
        s.settimeout(.4)
        return s.connect_ex(('127.0.0.1',3306)) == 0

def start_db():
    if db_ready():
        return
    db = subprocess.Popen([mysql, '--defaults-file='+str(mysql.with_name('my.ini')),
                           '--standalone','--bind-address=127.0.0.1'], cwd=xampp,
                          creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(120):
        if db.poll() is not None:
            break
        if db_ready():
            return
        time.sleep(.25)
    raise RuntimeError('Не удалось запустить MariaDB. Проверьте XAMPP.')

router = r"""<?php
if ((ip2long($_SERVER['REMOTE_ADDR']) & MASK_VALUE) !== NETWORK_VALUE) {
    http_response_code(403);
    exit;
}
$path = explode('?', $_SERVER['REQUEST_URI'])[0];
header('Cache-Control: no-store');
if ($path === '/check') {
    header('Content-Type: text/plain');
    echo 'OK - LAN';
    exit;
}
if ($path === '/' || $path === '/index.html') {
    header('Content-Type: text/html; charset=utf-8');
    echo preg_replace('~<link [^>]*https://fonts[^>]+>~','',file_get_contents('index.html'));
    exit;
}
if (preg_match('~^/api/(products|account|order|board)\.php$~D', $path)) {
    require getcwd().$path;
    exit;
}
if (preg_match('~^/(js/(vendor/)?[a-zA-Z0-9_-]+\.js|css/[a-zA-Z0-9_-]+\.css)$~D', $path)
    && is_file(getcwd().$path)) {
    header('Content-Type: '.(str_ends_with($path,'.js')?'application/javascript':'text/css').'; charset=utf-8');
    readfile(getcwd().$path);
    exit;
}
http_response_code(404);
"""

def free_port(host):
    for port in range(8091,8100):
        with socket.socket() as s:
            try:
                s.bind((host,port))
                return port
            except OSError:
                continue
    raise RuntimeError('Все порты 8091–8099 заняты.')

def verify(url):
    for _ in range(30):
        try:
            with http.open(url+'check', timeout=3) as response:
                if response.read() != b'OK - LAN':
                    raise RuntimeError('Ошибка проверки сервера.')
            break
        except urllib.error.URLError:
            time.sleep(.15)
    else:
        raise RuntimeError('Сервер не отвечает.')
    with http.open(url+'api/products.php',timeout=8) as response:
        print('Товаров в каталоге:', json.load(response)['count'])
    for path in ['', 'js/app.js', 'css/style.css']:
        with http.open(url+path,timeout=5) as response:
            if not response.read():
                raise RuntimeError('Пустая страница '+path)
    for path in ['config.php','promocodes.sql','.git/config','start-lan.cmd']:
        try:
            with http.open(url+path,timeout=3):
                raise RuntimeError('Открыт служебный файл '+path)
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise

def main():
    address = choose_network()
    host = str(address.ip)
    start_db()
    endpoint = f'{host}:{free_port(host)}'
    url = 'http://'+endpoint+'/'
    with tempfile.TemporaryDirectory() as folder:
        script = Path(folder)/'router.php'
        script.write_text(router.replace('MASK_VALUE',str(int(address.network.netmask)))
                          .replace('NETWORK_VALUE',str(int(address.network.network_address))),encoding='ascii')
        server = subprocess.Popen([php,'-d','display_errors=0','-S',endpoint,script])
        try:
            verify(url)
            print('\nОткройте на телефоне в той же сети:',url)
            print('Проверка связи:',url+'check')
            print('Используйте только доверенную сеть. При проблемах проверьте доступ к локальной сети в VPN.')
            if '--check' not in sys.argv:
                print('Для остановки нажмите Ctrl+C или закройте окно.')
                server.wait()
        finally:
            if server.poll() is None:
                server.terminate()
                server.wait()

try:
    main()
except KeyboardInterrupt:
    pass
except Exception as error:
    print('Ошибка:',error)
    sys.exit(1)
