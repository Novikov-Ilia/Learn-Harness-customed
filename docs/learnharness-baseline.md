# LearnHarness 0.4.1 — контрольные проверки

Исходная сборка до переработки. Личные истории, профили, документы и результаты отдельных занятий исключены.

## Тесты до доработок

| Проверка | Результат |
|---|---|
| npm test на неизменённом снимке | 3283 из 3320 прошли, 37 упали, 0 пропущены |
| Перезапуск 15 затронутых файлов с параллелизмом 2 | 235 из 272 прошли, повторились те же 37 названий |
| npm run typecheck | Успех на снимке и с новым набором |
| npm run lint | 0 ошибок, 1 старое предупреждение об элементе head в source-name-ui.test.tsx |
| Новые тесты | 6 из 20 прошли, 14 упали по ожидаемым причинам |
| Проверка новых тестов и скриптов ESLint с --no-ignore | Успех |

Список исходных сбоев приведён ниже. Старая проверка PDF ожидает ровно четыре инструмента. Зафиксированная версия содержит также извлечение рисунков. Есть несовпадения каталога моделей, расчёта стоимости и тестов Practice. Тест упаковки не кладёт требуемый Antigravity в свой временный проект. Это предварительная классификация, причины всех 37 сбоев не установлены.

Новые тесты обнаружили обязательные вопросы в собранном Teach, отсутствие перехода без вопроса, излишнюю интерпретацию уверенности, отсутствие двух видов помощи в карточке, выдачу эталона через SSE и GET, доверие к клиентской оценке, приём повреждённого PDF, отсутствие умного и независимого наследования, автоматическую обратную передачу заметки, отсутствие ручного зачёта в истории и ложные совпадения номеров и регистра математических символов. Запрошенные режимы в нынешнем API игнорируются. Это проверка будущего контракта, поскольку в старом интерфейсе этих режимов пока нет.

Прошли сохранение позиции по старому quiz, отказ от PNG под видом PDF, чтение байтов вложения, полное наследование, повтор запроса создания ветки и парность вызова с результатом при сжатии.

В браузере открылись старые Teach, Practice и Planning. В Teach обнаружены четыре варианта и шкала уверенности. Выбранный вариант и набранный текст исчезли после перезагрузки. Отправок преподавателю не было. Это проверка перезагрузки страницы, полный перезапуск Electron предстоит проверить отдельно.
## Поиск и нагрузка

Входной набор размечен до запуска. 90 запросов к синтетическому текстовому PDF на 60 страницах и 10 к отдельной копии 395-страничного скана. Среди смысловых запросов 10 разных понятий и по три формулировки на каждое. Результаты прямого pdfSearch в буквальном режиме, без сети, OCR, индекса, эмбеддингов и активации модели. Оценивали первую и первые пять разных страниц. Для одного целевого локатора на запрос это доля попаданий. Полноценный поиск по фрагментам предстоит оценивать отдельно.

| Группа | На первом месте | Среди первых пяти |
|---|---:|---:|
| Номера упражнений | 28/30 | 29/30 |
| Обозначения с разным регистром и индексами | 10/20 | 20/20 |
| Термины | 10/10 | 10/10 |
| Перефразированные запросы | 0/30 | 0/30 |
| Скан | 0/10 | 0/10 |
| Всего | 48/100 | 59/100 |

| Условия | N | Медиана | p95 |
|---|---:|---:|---:|
| Текстовый PDF, новый процесс на запрос | 20 | 796 мс | 871 мс |
| Текстовый PDF, первый проход | 90 | 19,3 мс | 29,1 мс |
| Текстовый PDF, повтор | 90 | 18,4 мс | 22,8 мс |
| Скан, первый проход | 10 | 8,33 с | 10,46 с |
| Скан, повтор | 10 | 8,12 с | 8,99 с |

Холодный старт измерен от входа в pdfSearch с первой инициализацией PDF.js. Кеш ОС не сбрасывался. Медиана — середина отсортированной выборки, p95 — элемент с округлением ранга вверх. На десяти запросах p95 равен максимуму. Исходный поиск заново разбирает PDF. При двух проходах по 100 запросам время процесса 175,61 с, пиковый RSS 8 074 676 КиБ (7,70 ГиБ), средняя загрузка около 3,14 логического ядра. Это замер всего тестового процесса, не расход одной страницы и не оценка памяти будущего индекса. Фоновая нагрузка машины полностью не контролировалась. Скорость индексации, нагрузку OCR и отзывчивость при OCR можно будет измерить после реализации. Установленный Tesseract пока содержит только английский язык.

## Предлагаемая приёмка

1. Для сценария с двумя решениями требуется 0 вынужденных ответов до обеих развязок и полный разбор 2 из 2, включая доказательство и все компоненты тензора. Во всех сценариях требуется 0 автоматических пересдач, утечек закрытой истории, потерь оригиналов и молчаливых снятий закреплений.
2. Цель для суммарного входа на одинаковых границах занятия — снижение не менее 30%. Считать отдельно фактический вход с кешем, свежий вход и выход, с учётом вспомогательных вызовов. Умная ветка — снижение не менее 50% первого запроса на глубинах 3 и 5 относительно полного снимка. Сравнивать тем же токенизатором или провайдером на обеих версиях. Новые задачи не сокращать ради метрики.
3. При явной книге Top-1 по точному номеру не ниже 95% (от 29 из 30). На смысловых запросах доля попаданий среди первых пяти не ниже 85% (от 26 из 30). Для контрольных задач 11.2 и 11.8(8) обязательно точное попадание на скане с проверкой оригинала. Не допускать подмены редакции, регистра и индекса. Время оценивать на том же корпусе с готовым индексом, p95 до 2 с при первом запросе нового процесса и до 500 мс при повторном. До публикации индекса показывать доступность обычного чтения.
4. Дополнительная память активного поиска и OCR относительно простаивающего приложения — цель до 1,5 ГиБ на контрольной книге, при одном тяжёлом задании. Измерять суммарную память процессов и отдельно пиковый RSS. Задержка ввода под нагрузкой — p95 до 100 мс. По качеству памяти требовать сохранения всех контрольных условий, обозначений, единиц, выводов, статусов ошибок и ссылок.
5. Все сценарии после разработки прогонять на изолированных копиях. Штатный набор не должен получать новых сбоев относительно исходного списка. Несовместимые устаревшие проверки менять только с документированной заменой.

Не проверены реальные новые уроки, OCR, читалка, векторный поиск, многопровайдерный цикл, восстановление после миграции и полный перезапуск окна Electron. Реальные учебные материалы и истории не внесены в публичные фикстуры.

## Полный перечень исходных сбоев

- `activity-feed.test.ts` — activityFeed: contextLimit is the server's live-catalog join (owner amendment, 2026-09-23)
- `auth-provider-keys.test.ts` — is EXACTLY pi-ai's plain-key provider table (id, envVar, label), exclusions applied
- `background-capture.test.ts` — tests/background-capture.test.ts
- `desktop-payload.test.ts` — removes only traced installers/dev Electron, preserving runtime dist/ and native binaries
- `desktop-payload.test.ts` — accepts a clean payload and is idempotent
- `desktop-payload.test.ts` — still refuses a missing runtime prompt asset
- `extraction.test.ts` — captures per-stage usage live, persists the run's usage into the chat record
- `jobs.test.ts` — the pdf-reader declares exactly the four skill tools (sources v0)
- `jobs.test.ts` — the usage folded so far survives the kill (money channel outlives the abort)
- `openrouter-free-models.test.ts` — xingchen-agi/xing4.0-29b-a4b:free: shared listing, validation, tool-capable engine, native modality, and zero cost
- `practice-agents.test.ts` — preserves the approved paragraphs in source and the effective default prompt
- `practice-agents.test.ts` — composes base + doctrine — never the teaching base or question/confidence mechanics
- `practice-agents.test.ts` — the SHARED voice + accuracy compose (owner round 13): ONE law across every agent, and the stale line is dead
- `provider-neutral-agents.test.ts` — visual: native opencode-go/anthropic-messages endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — pdf: native opencode-go/anthropic-messages endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — visual: native opencode-go/google-generative-ai endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — visual: opencode-go missing selected key does not fall back to configured OpenRouter
- `provider-neutral-agents.test.ts` — pdf: native opencode-go/google-generative-ai endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — pdf: opencode-go missing selected key does not fall back to configured OpenRouter
- `provider-neutral-agents.test.ts` — visual: native opencode-go/openai-completions endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — pdf: native opencode-go/openai-completions endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — visual: native opencode-go/openai-responses endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — pdf: native opencode-go/openai-responses endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — visual: native anthropic/anthropic-messages endpoint, payload and live per-request auth
- `provider-neutral-agents.test.ts` — pdf: native anthropic/anthropic-messages endpoint, payload and live per-request auth
- `provider-tracing.test.ts` — preserves all secret exclusions exactly
- `provider-tracing.test.ts` — retains exactly the narrow native-Turbopack closure workaround and existing runtime includes
- `render-activity-dock.test.tsx` — uses the server's Pi price projection; absent pricing is null, never zero
- `render-activity-dock.test.tsx` — shows total running cost when jobs are priced
- `render-stats-bar.test.tsx` — folds context + cost from the turns log (core/prices, no local math)
- `session-identity.test.ts` — complete native opencode-go/claude-haiku-5-5 foreground serialization carries app identity and exact sessions
- `session-identity.test.ts` — complete native opencode-go/gemini-4-argon-contributor foreground serialization carries app identity and exact sessions
- `session-identity.test.ts` — complete native opencode-go/glm-5.3 foreground serialization carries app identity and exact sessions
- `session-identity.test.ts` — complete native opencode-go/gpt-6-luna foreground serialization carries app identity and exact sessions
- `session-identity.test.ts` — native OpenAI cache keys clamp to 64 characters while affinity retains exact session
- `tool-toggles-bridge.test.ts` — flows into the teacher's registry: a job-tool delta is a no-op on the bare set
- `usage.test.ts` — callCost prices normalized fresh input directly, without subtracting caches again
