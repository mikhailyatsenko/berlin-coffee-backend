# 04: Деплой и проверка production

**What to build:** новая схема работает на production, старый сайт работает как раньше, и фронтенд можно переводить на Features.

**Blocked by:** 01 (Фильтр мест по Features), 02 (Features у места и у Shortlist)

**Status:** ready-for-human

**Spec:** `../berlincoffeemap/.scratch/feature-catalog/spec.md` (часть «Бэкенд»), рядом `amenity-table.md` с составом каталога и `decisions.md`. Прочитай их первыми: решения приняты, не пересматривай. Термины Feature и Amenity: `CONTEXT.md`.

Пуш в main запускает деплой, поэтому его делает или явно разрешает пользователь. Тикет 03 ждать не нужно.

- [ ] CI и деплой прошли
- [ ] `featureGroups` на production отдаёт 5 групп и 19 Features
- [ ] `filteredPlaces` с `featureIds: ["wifi"]` и с `additionalInfo: ["Free Wi-Fi"]` дают одинаковый `total`
- [ ] `place` отдаёт `features`, `neighborhoodShortlists` отдаёт `featureIds`
- [ ] На текущем сайте (старый фронтенд) работают Filters, переход из Shortlist на карту и страница места
- [ ] `.scratch/amenity-tag-dedup/problem.md` переведён в `resolved` со ссылкой на spec
- [ ] После проверки статус этого тикета `resolved`: это открывает тикеты фронтенда `../berlincoffeemap/.scratch/feature-catalog/issues/` 01 и 02

**Откат:** пока новый фронтенд не вышел, бэкенд можно откатить свободно. После его выхода сначала откатывается фронтенд.
