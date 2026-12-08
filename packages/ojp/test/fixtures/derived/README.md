# Derived edge-case fixtures

Each file is derived from a response recorded in `..` (no live call).
- Subsets keep the recorded envelope and response context byte for byte, and only a selection of whole
  `StopEventResult` elements, in the order listed in the table (not always the recorded order).
- An edit is listed when there is one.
- Result ids are the recorded `StopEventResult/Id` values.

| File | Source | Results kept | Edit and purpose |
|---|---|---|---|
| `cancelled.response.xml` | `stop-events__cornavin-cff__2026-11-18T194713.response.xml` | `e65b1cab-32c7-4318-8214-2d8b0d9ed937`, `c5bcd641-c4cc-4d93-85f6-0f00651dd4fe`, `c3f2a38f-c4cb-4cb9-a471-203954f230e1` | None. RL4 at 19:31 with `Service/Cancelled` and `NotServicedStop`; RL4 at 19:01 with `NotServicedStop` only (the call is not served); the RL4 replacement at 19:31 with `Service/Unplanned` (an extra trip) |
| `no-realtime.response.xml` | `stop-events__annemasse-deffaugt-250__2026-11-19T081514.response.xml` | `a46896ac-bfd2-44af-a570-40324d251d6f`, `a69856ff-e18f-40cb-8e37-e56a459468c2`, `fb81f9d4-5cb3-426d-83d5-e5a261bf962c` | None. TAC buses T1, T1 and T2 (`ojp:87_TAC`), with no `EstimatedTime` |
| `delay.response.xml` | `stop-events__bel-air__2026-11-18T194714.response.xml` | `72289485-0d36-4af6-8943-d09453725770`, `ed8932d0-1e5b-4c71-a9e8-c108b7a4dada`, `330221f6-fa4a-481d-8302-8ed4b183abcd` | None. Tram 18 at +31 min 24 s, +5 min 12 s and +18 s |
| `under-one-minute.response.xml` | `stop-events__cornavin-tpg-250__2026-11-19T073158.response.xml` | `3e4cabf7-9fd4-418d-a8ff-7a8768252f76`, `476c9366-a5c7-4824-a781-d05b1ec89f64` | None. Lines 10 and 9, estimated 24 s and 42 s after the response timestamp |
| `same-line-cornavin.response.xml` | `stop-events__cornavin-tpg-250__2026-11-19T073158.response.xml` | `524c7b6c-e1f6-49a2-aae7-968aaed6adf2`, `549fe284-386c-4834-98a6-43528bbd5775`, `db738cc7-89b3-4340-9461-537a653a02c4`, `6ca39619-e678-4370-87d4-a62041df072b`, `6007d01c-a408-41d4-b81f-54f8fb8328bd`, `1a58f453-7dd9-4a4d-a006-d00b5194d7e3` | None. The first 6 results of tram 14 (`ojp:91014:D`, `H`) at Cornavin |
| `same-line-bel-air.response.xml` | `stop-events__bel-air-250__2026-11-19T073156.response.xml` | `f6d87230-d065-4ef0-bf3d-8fd5a03545e4`, `d86cfadc-00dd-474f-ab6c-fdd77a656c6c`, `ff92e914-3726-4b27-b444-39a655f5805e`, `c23b1fa0-a97b-41d9-b8b4-8614f94881de`, `e4286737-42b9-4feb-a84c-96150befbb59`, `d10f2798-c8b1-4701-89af-d56de4db0539` | None. The same line and direction at Bel-Air, recorded 2 s earlier |
| `missing-required-element.response.xml` | `stop-events__bel-air-250__2026-11-19T073156.response.xml` | `ff92e914-3726-4b27-b444-39a655f5805e`, `99a19563-043a-476b-b17b-e64d00ae7b09` | The `TimetabledTime` of the second result is removed |
| `malformed.response.xml` | `stop-events__vernier-village-250__2026-11-19T081510.response.xml` | — | Truncated 1,500 characters into the first `StopEventResult`: not well-formed XML |
| `empty-stop.response.xml` | `stop-events__vernier-village-250__2026-11-19T081510.response.xml` | — | The envelope of the source; the delivery body is replaced by the error shape of the VDV example `error_response.xml` (`siri:Status` false, `siri:NoInfoForTopicError`, `ErrorCondition/StopEventProblemType`) with `STOPEVENT_NOEVENTFOUND`: a stop without departures, which is not an error |
| `provider-error.response.xml` | `stop-events__vernier-village-250__2026-11-19T081510.response.xml` | — | The same shape with `STOPEVENT_DATEOUTOFRANGE` (an XSD problem code) and `siri:OtherError`: a provider error condition. Not observed live; the shape is from the VDV example |
