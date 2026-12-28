# 04: Деплой и проверка production

**What to build:** новая схема работает на production, старый сайт работает как раньше, и фронтенд можно переводить на Features.

**Blocked by:** 01 (Фильтр мест по Features), 02 (Features у места и у Shortlist)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/feature-catalog/spec.md` (часть «Бэкенд»), рядом `amenity-table.md` с составом каталога и `decisions.md`. Прочитай их первыми: решения приняты, не пересматривай. Термины Feature и Amenity: `CONTEXT.md`.

Пуш в main запускает деплой, поэтому его делает или явно разрешает пользователь. Тикет 03 ждать не нужно.

- [x] CI и деплой прошли
- [x] `featureGroups` на production отдаёт 5 групп и 19 Features
- [x] `filteredPlaces` с `featureIds: ["wifi"]` и с `additionalInfo: ["Free Wi-Fi"]` дают одинаковый `total`
- [x] `place` отдаёт `features`, `neighborhoodShortlists` отдаёт `featureIds`
- [x] На текущем сайте (старый фронтенд) работают Filters, переход из Shortlist на карту и страница места
- [x] `.scratch/amenity-tag-dedup/problem.md` переведён в `resolved` со ссылкой на spec
- [x] После проверки статус этого тикета `resolved`: это открывает тикеты фронтенда `../berlincoffeemap/.scratch/feature-catalog/issues/` 01 и 02

**Откат:** пока новый фронтенд не вышел, бэкенд можно откатить свободно. После его выхода сначала откатывается фронтенд.

## Comments

2026-12-28: задеплоен `63b5a14`. Проверено автоматически. Старый сайт проверен запросами старого клиента к production API, не в браузере.
