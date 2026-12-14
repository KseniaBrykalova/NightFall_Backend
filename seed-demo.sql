-- Замените значение -1 на ID зарегистрированного демонстрационного аккаунта.
-- Повторный запуск в том же аккаунте не дублирует строки.
BEGIN;

CREATE TEMP TABLE nightfall_demo_account (id integer PRIMARY KEY) ON COMMIT DROP;
INSERT INTO nightfall_demo_account VALUES (-1);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users JOIN nightfall_demo_account USING (id)) THEN
    RAISE EXCEPTION 'Укажите ID существующего демонстрационного аккаунта';
  END IF;
END $$;

SELECT users.id FROM users JOIN nightfall_demo_account USING (id) FOR UPDATE OF users;

INSERT INTO payments (id, user_id, name, category, amount, date, automatic, paid, generated, subscription_id, mark)
SELECT md5('nightfall-demo:' || account.id || ':' || n)::uuid,
       account.id,
       (ARRAY['Интернет','Кино','Музыка','Облачное хранилище','Спорт','Обучение','Программы'])[1 + (n - 1) % 7],
       (ARRAY['Связь','Фильмы','Музыка','Облако','Спорт','Образование','Программы'])[1 + (n - 1) % 7],
       149 + 19.5 * n,
       (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow')::date - (3 * n),
       false, true, false, NULL,
       (ARRAY['И','К','М','О','С','О','П'])[1 + (n - 1) % 7]
FROM nightfall_demo_account AS account
CROSS JOIN generate_series(1, 49) AS item(n)
ON CONFLICT (id) DO NOTHING;

SELECT count(*) AS seeded_payments
FROM nightfall_demo_account AS account
CROSS JOIN generate_series(1, 49) AS item(n)
JOIN payments ON payments.id = md5('nightfall-demo:' || account.id || ':' || n)::uuid;

COMMIT;
