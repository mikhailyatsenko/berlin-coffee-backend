# 02: Features у места и у Shortlist

**What to build:** страница места получает от API Features этого места с теми же названиями, что в фильтре. Shortlist отдаёт id Features, чтобы ссылка на карту отметила нужные пункты.

**Blocked by:** 01 (Фильтр мест по Features)

**Status:** resolved

**Spec:** `../berlincoffeemap/.scratch/feature-catalog/spec.md` (часть «Бэкенд»), рядом `amenity-table.md` с составом каталога и `decisions.md`. Прочитай их первыми: решения приняты, не пересматривай. Термины Feature и Amenity: `CONTEXT.md`.

**Важно:** пуш в main запускает деплой. Не пушь без согласия пользователя. Репозиторий публичный.

- [x] `place` отдаёт `features` в порядке каталога, вычисляя их из уже загруженных Amenities без нового запроса к базе
- [x] У места без Features `place` отдаёт пустой список; остальные запросы отдают null и не менялись
- [x] Табличный тест из тикета 01 расширен: место с одной Amenity находится фильтром, **и** `place` отдаёт у него ту же Feature; Amenity со значением `false` не считается в обоих случаях
- [x] `Shortlist.featureIds`: work = `laptopFriendly`, `wifi`; dogFriendly = `dogsAllowed`; outdoorSeating = `outdoorSeating`; breakfastBrunch = `breakfastBrunch`
- [x] Для каждой Shortlist фильтр по `featureIds` и фильтр по `amenities` дают одинаковое число мест (в существующих тестах подборок)
- [x] Отбор мест в Shortlist, `Shortlist.amenities` и `additionalInfo` не менялись
- [x] Типы GraphQL перегенерированы и закоммичены; проверка типов и `npm test` проходят

## Comments

**2026-12-28, реализовано** (ветка `feature-catalog`, в main не влито, не запушено).

- `place.features`: `featuresOf` в `src/amenities/features.ts` считает Features из уже загруженного `additionalInfo`, нового запроса к базе нет. Остальные резолверы не тронуты и отдают null.
- `Shortlist.featureIds`: рядом с `amenities` в `src/amenities/shortlists.ts`. Отбор мест по-прежнему идёт по `amenities`.
- Тесты: табличный тест проверяет фильтр и `place` вместе; для каждой Shortlist сверяются итоги по `amenities` и по `featureIds`. `npm test`: 393 из 393, `tsc --noEmit` и сборка чистые.

Мелкие решения:

- Правило «есть ли Feature» записано дважды: в агрегации для фильтра и в JS для `place`. Иначе `place` понадобился бы дополнительный расчёт в базе; расхождение ловит табличный тест.
- `null` внутри `additionalInfo` не ломает страницу места: фильтр его тоже переносит. На это есть тест.

Code-review: по spec замечаний нет, нарушений стандартов нет. Исправлено: повторная развёртка каталога, тип хранимых Amenities, имя помощника в тесте. Не исправлялось: id Features в подборках остаются строками без отдельного типа, опечатку ловят тесты.

**2026-12-28, изменено позже:** `featureIds` подборки work теперь только `laptopFriendly`, без `wifi`. См. `.scratch/collections/issues/02-work-shortlist-without-wifi.md`.
