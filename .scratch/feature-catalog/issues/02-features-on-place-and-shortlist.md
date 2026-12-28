# 02: Features у места и у Shortlist

**What to build:** страница места получает от API Features этого места с теми же названиями, что в фильтре. Shortlist отдаёт id Features, чтобы ссылка на карту отметила нужные пункты.

**Blocked by:** 01 (Фильтр мест по Features)

**Status:** ready-for-agent

**Spec:** `../berlincoffeemap/.scratch/feature-catalog/spec.md` (часть «Бэкенд»), рядом `amenity-table.md` с составом каталога и `decisions.md`. Прочитай их первыми: решения приняты, не пересматривай. Термины Feature и Amenity: `CONTEXT.md`.

**Важно:** пуш в main запускает деплой. Не пушь без согласия пользователя. Репозиторий публичный.

- [ ] `place` отдаёт `features` в порядке каталога, вычисляя их из уже загруженных Amenities без нового запроса к базе
- [ ] У места без Features `place` отдаёт пустой список; остальные запросы отдают null и не менялись
- [ ] Табличный тест из тикета 01 расширен: место с одной Amenity находится фильтром, **и** `place` отдаёт у него ту же Feature; Amenity со значением `false` не считается в обоих случаях
- [ ] `Shortlist.featureIds`: work = `laptopFriendly`, `wifi`; dogFriendly = `dogsAllowed`; outdoorSeating = `outdoorSeating`; breakfastBrunch = `breakfastBrunch`
- [ ] Для каждой Shortlist фильтр по `featureIds` и фильтр по `amenities` дают одинаковое число мест (в существующих тестах подборок)
- [ ] Отбор мест в Shortlist, `Shortlist.amenities` и `additionalInfo` не менялись
- [ ] Типы GraphQL перегенерированы и закоммичены; проверка типов и `npm test` проходят
