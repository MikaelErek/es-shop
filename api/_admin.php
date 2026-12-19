<?php
declare(strict_types=1);

// Подключается из account.php только для администратора.
function auditShop(string $event, string $details): void {
    global $user;
    queryShop('INSERT INTO admin_log(actor,event,details) VALUES(?,?,?)', [$user['login'],$event,$details]);
}

function adminView(string $page): never {
    $rows = match ($page) {
        'users' => queryShop('SELECT id,login,is_admin FROM users ORDER BY login'),
        'promos' => queryShop('SELECT code,min_qty,discount_percent,active FROM promo_codes ORDER BY code'),
        'log' => queryShop('SELECT created_at,actor,event,details FROM admin_log ORDER BY id DESC LIMIT 200'),
        'stats' => queryShop("SELECT DATE(created_at) day, COUNT(*) amount, SUM(total) revenue
            FROM orders WHERE status='done' AND created_at >= CURRENT_DATE - INTERVAL 13 DAY
            GROUP BY DATE(created_at) ORDER BY day"),
        default => failShop('Раздел не найден',404)
    };
    json_response(200,['rows'=>$rows->fetchAll(),'today'=>queryShop('SELECT CURRENT_DATE')->fetchColumn()]);
}

function adminNumber(mixed $v, int $min=0, int $max=99999999): int {
    if (!is_string($v) && !is_int($v)) failShop('Ожидается целое число');
    $n = filter_var($v,FILTER_VALIDATE_INT);
    if ($n===false || $n<$min || $n>$max) failShop("Введите целое число от $min до $max");
    return $n;
}

function adminText(mixed $v,int $max,bool $required=true): string {
    if (!is_string($v) || mb_strlen($v)>$max || ($required && trim($v)===''))
        failShop("Проверьте текстовое поле (до $max символов)");
    return trim($v);
}

function editProduct(array $data): void {
    $id = adminNumber($data['id']??0);
    $name = adminText($data['name']??null,150);
    $desc = adminText($data['short_desc']??'',300,false);
    $cat = adminNumber($data['category_id']??null,1);
    $price = adminText($data['price']??null,11);
    if (!preg_match('/^\d{1,8}(\.\d{1,2})?$/D',$price)) failShop('Проверьте цену');
    $qty = adminNumber($data['stock']??null);
    $fields = $data['specs']??null;
    if (!is_array($fields) || count($fields)>40) failShop('Допустимо до 40 характеристик');
    $specs = [];
    foreach ($fields as $key=>$val) {
        $key = adminText($key,60);
        if (!is_scalar($val)) failShop('Неверная характеристика');
        $specs[$key] = adminText((string)$val,300);
    }
    $args = [$name,$cat,$price,$qty,$desc,json_encode((object)$specs,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)];
    if (!queryShop('SELECT id FROM categories WHERE id=?',[$cat])->fetch()) failShop('Категория не найдена');
    if ($id) {
        $old = queryShop('SELECT stock,price FROM products WHERE id=? FOR UPDATE',[$id])->fetch();
        if (!$old) failShop('Товар не найден',404);
        if ((int)$old['stock']!==adminNumber($data['previous']??null))
            failShop('Остаток изменился. Откройте раздел повторно.',409);
        queryShop('UPDATE products SET name=?,category_id=?,price=?,stock=?,short_desc=?,specs=? WHERE id=?',[...$args,$id]);
        auditShop('Изменение товара',"#$id $name · остаток {$old['stock']} → $qty · цена {$old['price']} → $price");
    } else {
        queryShop('INSERT INTO products(name,category_id,price,stock,short_desc,specs) VALUES(?,?,?,?,?,?)',$args);
        auditShop('Добавление товара','#'.db()->lastInsertId()." $name · $qty шт. · $price ₽");
    }
}

function editPromo(array $data): void {
    $code = adminText($data['code']??null,40);
    $min = adminNumber($data['min_qty']??null,1);
    $discount = adminNumber($data['discount_percent']??null,1,100);
    $active = adminNumber($data['active']??null,0,1);
    $exists = queryShop('SELECT code FROM promo_codes WHERE code=? FOR UPDATE',[$code])->fetch();
    if ($exists && empty($data['edit'])) failShop('Такой код уже существует',409);
    if ($exists) queryShop('UPDATE promo_codes SET min_qty=?,discount_percent=?,active=? WHERE code=?',[$min,$discount,$active,$code]);
    else queryShop('INSERT INTO promo_codes(code,min_qty,discount_percent,active) VALUES(?,?,?,?)',[$code,$min,$discount,$active]);
    auditShop('Промокод',"$code · $discount% от $min шт. · ".($active?'включён':'выключен'));
}

function editRole(array $data): void {
    global $user;
    $id = adminNumber($data['id']??null,1);
    if ($id===(int)$user['id']) failShop('Нельзя менять собственные права');
    $role = adminNumber($data['is_admin']??null,0,1);
    $login = queryShop('SELECT login FROM users WHERE id=? FOR UPDATE',[$id])->fetchColumn();
    if (!$login) failShop('Пользователь не найден',404);
    queryShop('UPDATE users SET is_admin=? WHERE id=?',[$role,$id]);
    auditShop('Права пользователя',$login.' → '.($role?'администратор':'покупатель'));
}
