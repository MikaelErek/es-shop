<?php
declare(strict_types=1);
require_once __DIR__ . '/_session.php';

function failShop(string $message, int $code = 422): never {
    json_response($code, compact('message'));
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $orders = [];
    if ($user) {
        $admin = isset($_GET['admin']) && $user['is_admin'];
        $where = $admin ? '' : 'WHERE o.user_id=?';
        $rows = queryShop("SELECT o.id,o.public_number,o.created_at,o.status,o.payment_method,
            o.delivery_method,o.total,p.name,i.qty,i.price_at_order
            FROM orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
            $where ORDER BY o.id DESC,i.id", $admin ? [] : [$user['id']]);
        foreach ($rows as $row) {
            $id = $row['id'];
            $orders[$id] ??= array_diff_key($row, array_flip(['name','qty','price_at_order']));
            $orders[$id]['items'][] = array_intersect_key($row, array_flip(['name','qty','price_at_order']));
        }
    }
    json_response(200, ['user'=>$user ?: null, 'orders'=>array_values($orders)]);
}

require_method('POST');
$data = json_decode(file_get_contents('php://input', false, null, 0, 65536), true);
if (!is_array($data)) failShop('Неверные данные');
$action = $data['action'] ?? '';
if ($action === 'logout') {
    session_destroy();
    json_response(200, ['ok'=>true]);
}
if (in_array($action, ['login','register'], true)) {
    $login = $data['login'] ?? '';
    $password = $data['password'] ?? '';
    if (!is_string($login) || !preg_match('/^[\p{L}0-9_.-]{3,40}$/uD', $login))
        failShop('Логин должен содержать от 3 до 40 букв, цифр или знаков . _ -');
    if (!is_string($password) || mb_strlen($password)<8 || strlen($password)>72 || str_contains($password,"\0"))
        failShop('Пароль должен содержать минимум 8 символов и занимать до 72 байт');
    if ($action === 'register') {
        try {
            queryShop('INSERT INTO users(login,password_hash) VALUES (?,?)',
                [$login,password_hash($password,PASSWORD_DEFAULT)]);
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) failShop('Этот логин уже занят',409);
            throw $e;
        }
        $uid = db()->lastInsertId();
    } else {
        $record = queryShop('SELECT id,password_hash FROM users WHERE login=?',[$login])->fetch();
        if (!$record || !password_verify($password,$record['password_hash']))
            failShop('Неверный логин или пароль',401);
        $uid = $record['id'];
    }
    session_regenerate_id(true);
    $_SESSION['uid'] = $uid;
    json_response(200,['ok'=>true]);
}

if (empty($user['is_admin'])) failShop('Нужны права администратора',403);
$id = filter_var($data['id'] ?? null,FILTER_VALIDATE_INT);
if (!$id || $id<1) failShop('Неверный номер');
if ($action === 'status') {
    $status = $data['status'] ?? '';
    if (!in_array($status,['new','processing','assembled','shipped','done','cancelled'], true))
        failShop('Неизвестный статус');
    if (!queryShop('SELECT id FROM orders WHERE id=?',[$id])->fetch()) failShop('Заказ не найден',404);
    queryShop('UPDATE orders SET status=? WHERE id=?',[$status,$id]);
} elseif ($action === 'board') {
    $parts = $data['parts'] ?? null;
    if (!is_array($parts) || count($parts)>100) failShop('Допустимо до 100 компонентов');
    $rows = [];
    foreach ($parts as $part) {
        $row = [$id];
        foreach (['name'=>100,'role'=>150,'power'=>150,'voltage'=>80,'purpose'=>400,'typical_use'=>300] as $key=>$limit) {
            $v = $part[$key] ?? '';
            if (!is_string($v) || mb_strlen($v)>$limit || ($key==='name' && trim($v)===''))
                failShop('Проверьте названия и длину описаний');
            $row[] = trim($v);
        }
        foreach (['x','y','z'] as $axis) {
            $v = $part['position'][$axis] ?? null;
            if (!is_numeric($v) || abs((float)$v)>999) failShop('Проверьте координаты');
            $row[] = $v;
        }
        $rows[] = $row;
    }
    db()->beginTransaction();
    if (!queryShop('SELECT id FROM products WHERE id=? FOR UPDATE',[$id])->fetch()) {
        db()->rollBack();
        failShop('Товар не найден',404);
    }
    queryShop('DELETE FROM board_components WHERE product_id=?',[$id]);
    foreach ($rows as $row) queryShop('INSERT INTO board_components
        (product_id,name,role,power,voltage,purpose,typical_use,x,y,z) VALUES (?,?,?,?,?,?,?,?,?,?)',$row);
    db()->commit();
} else failShop('Неизвестная операция');
json_response(200,['ok'=>true]);
