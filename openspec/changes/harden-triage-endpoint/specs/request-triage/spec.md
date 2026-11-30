# Spec Delta

## Purpose

Разбор входящей заявки клиента: API определяет тему и предлагает черновик ответа, а при любом сбое модели переводит заявку в ручной разбор, чтобы менеджер не получил непроверенный результат.

## ADDED Requirements

### Requirement: Validate triage input
`POST /api/triage` SHALL принимать только тело в виде JSON-объекта с полем `text`, содержащим строку, непустую после удаления пробельных символов по краям. В остальных случаях система MUST отвечать HTTP 400 с телом `{"status":"invalid_input"}` и MUST NOT обращаться к модели.

#### Scenario: Missing, empty or non-string text
- **WHEN** клиент отправляет `{}`, `{"text":""}`, `{"text":"   "}` или `{"text":42}`
- **THEN** система отвечает HTTP 400 и `{"status":"invalid_input"}`

#### Scenario: Malformed JSON body
- **WHEN** клиент отправляет тело, которое не является корректным JSON, или JSON, который не является объектом
- **THEN** система отвечает HTTP 400 и `{"status":"invalid_input"}`

### Requirement: Return validated model result
При корректном ответе модели система SHALL отвечать HTTP 200 и `{"status":"ready","topic":<тема>,"draft":<черновик>}`. Ответ корректен, если это JSON-объект, `topic` — одно из `delivery`, `pricing`, `other`, а `draft` — строка, непустая после удаления пробельных символов по краям. Другие поля из ответа модели MUST NOT попадать в ответ API.

#### Scenario: Valid model answer
- **WHEN** клиент отправляет `{"text":"Сколько стоит доставка?"}` и модель возвращает допустимые тему и черновик
- **THEN** система отвечает HTTP 200 со `status` `ready`, темой и черновиком из ответа модели

### Requirement: Fall back to manual review on model failure
При таймауте, ошибке модели или неподходящем ответе система SHALL отвечать HTTP 200 и `{"status":"manual_review","topic":null,"draft":null}`. Неподходящий ответ — не JSON, не объект, тема вне допустимого списка или пустой либо нестроковый черновик.

#### Scenario: Model error
- **WHEN** вызов модели завершается ошибкой
- **THEN** система отвечает HTTP 200 и `{"status":"manual_review","topic":null,"draft":null}`

#### Scenario: Unusable model answer
- **WHEN** модель возвращает не JSON, тему `refund` или черновик из одних пробелов
- **THEN** система отвечает HTTP 200 и `{"status":"manual_review","topic":null,"draft":null}`

### Requirement: Bound model wait time
Система SHALL ждать ответ модели не дольше 300 мс. По истечении срока система MUST отменить вызов модели и ответить как при сбое модели.

#### Scenario: Model does not answer in time
- **WHEN** модель не отвечает в течение 300 мс
- **THEN** система отменяет вызов модели и отвечает HTTP 200 и `{"status":"manual_review","topic":null,"draft":null}`

### Requirement: Show triage result to manager
Страница SHALL показывать тему и черновик при `ready`. При `manual_review`, `invalid_input` или ошибке связи страница MUST показывать понятное менеджеру сообщение и MUST очищать ранее показанные тему и черновик. Текст из ответа MUST выводиться как текст, а не как разметка.

#### Scenario: Successful triage
- **WHEN** менеджер отправляет заявку и API отвечает `ready`
- **THEN** страница показывает тему и черновик

#### Scenario: Failure after a previous success
- **GIVEN** на странице показан черновик предыдущей заявки
- **WHEN** менеджер отправляет новую заявку и API отвечает `manual_review`
- **THEN** страница убирает прежние тему и черновик и сообщает, что заявку нужно разобрать вручную

#### Scenario: Invalid input
- **WHEN** менеджер отправляет пустую заявку
- **THEN** страница просит ввести текст заявки и не показывает черновик
