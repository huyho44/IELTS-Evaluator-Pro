# Core backend modules: integration notes

Tài liệu mô tả các module `auth`, `courses`, `submissions`, `grading`, `reviews`, `recommendations` với Prisma schema UUID hiện tại. Xem [hướng dẫn MVP](../guides/mvp.md) cho luồng giao diện và vận hành toàn hệ thống.

## Điều kiện chạy

- Lịch sử migration đã có bước tạo schema UUID và [ràng buộc nghiệp vụ](../../backend/prisma/migrations/20261025000000_enforce_domain_constraints/migration.sql). Chạy `npx prisma migrate deploy` từ `backend/` trên database phù hợp; bước chuyển schema xóa bảng legacy nên cần backup và kế hoạch chuyển dữ liệu trước khi dùng với dữ liệu cần giữ. Không chạy reset/db push lên database có dữ liệu.
- Schema hiện tại cần extension PostgreSQL `vector`. Đây là phụ thuộc có sẵn của schema, không do các module này thêm vào.
- Sinh lại Prisma Client sau khi cài dependencies hiện có.
- Đặt `AUTH_TOKEN_SECRET` phía server: bí mật ngẫu nhiên tối thiểu 32 byte. Không đưa vào frontend. Token Base64 cũ không được chấp nhận; đăng nhập lại để lấy JWT có chữ ký.
- Seed phải có role LEARNER/INSTRUCTOR/ADMIN. Không tự cấp quyền giáo viên/admin khi đăng ký.
- Adapter hỗ trợ `OPENAI` qua Responses API với `OPENAI_API_KEY`, hoặc gateway `JSON_HTTP` với `GRADING_PROVIDER_URL` (HTTPS; HTTP chỉ cho localhost) và tùy chọn `GRADING_PROVIDER_KEY`. Tạo rubric đã công bố, prompt version và grading config phù hợp; giữ khóa ở server. Khi chưa cấu hình AI, bài chuyển giảng viên chấm, không tạo điểm giả.
- `GRADING_WORKER_ENABLED=false` tắt poller; mặc định bật trong ứng dụng, tắt khi `NODE_ENV=test`. Poller dùng PostgreSQL/outbox và lease, không yêu cầu BullMQ. Worker riêng đã có: build rồi chạy `npm run start:worker`, đồng thời tắt worker trong tiến trình API và cấp cùng cấu hình server cho hai tiến trình.
- Tệp Speaking phải được hệ thống lưu trữ tạo thành FileAsset thuộc người nộp; module chỉ nhận ID, không nhận URL hay đường dẫn tùy ý.

## Hợp đồng HTTP

Mọi ID nghiệp vụ là UUID. API có xác thực dùng `Authorization: Bearer <accessToken>`.
Không tin `userId`, `learnerId` hoặc `teacherId` do client gửi; danh tính lấy từ session và quyền hiện tại trong DB.
ADMIN không tự có quyền chấm bài. Giáo viên phải có role INSTRUCTOR và phân công CourseInstructor.

| Nhóm | API |
| --- | --- |
| Auth | POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET /auth/me |
| Khóa học | GET /courses, /courses/:id, /courses/mine; POST /courses; PATCH /courses/:id |
| Ghi danh | POST /courses/:id/enroll, /courses/:id/leave |
| Nội dung | POST /courses/:id/chapters, /lessons, /activities; GET /courses/:id/lessons/:lessonId; POST /courses/:id/lessons/:lessonId/complete |
| Bài giao | GET/POST /courses/:id/assignments; POST /courses/:id/assignments/:assignmentId/versions |
| Lượt làm | POST /assignments/:id/attempts; GET /attempts/:id; PUT /attempts/:id/draft |
| Nộp bài | POST /assignments/:id/submissions (202); GET /submissions/:id; GET /me/submissions |
| Chấm | GET /grading-runs/:id; GET /submission-revisions/:id/assessment |
| Cấu hình | POST /grading/rubrics (instructor); POST /grading/configs (admin) |
| Chấm AI lại | POST /submission-revisions/:id/grading-runs với requestKey UUID; quyền giáo viên của khóa |
| Duyệt | GET /teacher/reviews; GET /reviews/:id; POST /reviews/:id/claim, /confirm, /resolve |
| Phúc khảo/công bố | POST /assessments/:id/appeals, /publish; id ở đây là AcceptedAssessment.id |
| Học tập | GET /me/skills; GET /me/recommendations |

Route cũ `/submission-revision/:id/assessment` được giữ làm alias. Route `/grading/simulate/:submissionId` đã bỏ vì tạo điểm cố định không phải đánh giá thật.

## Luồng frontend

1. Đăng nhập; accessToken hết hạn sau 15 phút. Refresh token được xoay mỗi lần dùng, session hết hạn sau 7 ngày. Logout thu hồi session.
2. Tạo/lấy attempt bằng POST /assignments/:id/attempts. Thời lượng tính từ thời điểm này, không từ lúc nộp.
3. GET /attempts/:id lấy đề/phiên bản đã ghim, câu hỏi không có đáp án, rubric và bản nháp.
4. Lưu nháp với `{ "lockVersion": 0, "payload": { "writingText": "..." } }`; dùng lockVersion mới trả về cho lần sau.
5. Nộp với attemptId. Gửi lại cùng payload của revision gần nhất trả về cùng revision; sửa nội dung tạo revision mới nếu còn quota.
6. Theo dõi `GET /submissions/:revisionId` qua trường processing; với AI có thể theo dõi gradingRunId riêng.
7. Lấy đánh giá qua endpoint assessment. Không lấy điểm trực tiếp từ trạng thái xử lý.

Writing:
```json
{ "attemptId": "<uuid>", "writingText": "Essay text" }
```
`contentText` được hỗ trợ như alias nhưng không được mâu thuẫn với writingText.

Objective:
```json
{ "attemptId": "<uuid>", "itemResponses": [
  { "assessmentItemId": "<uuid>", "textAnswer": "student card" },
  { "assessmentItemId": "<uuid>", "optionIds": ["<uuid>"] }
] }
```
Có thể bỏ qua câu chưa trả lời; server lưu câu bỏ trống và chấm 0. Không được gửi cả text và option cho sai loại câu hỏi.
Chấm đáp án chạy bền vững qua outbox; lỗi cấu hình không làm mất revision.
Điểm trả theo RAW và maxScore, không tự suy band khi chưa có bảng quy đổi được hỗ trợ.
Hỗ trợ TEXT_EXACT (trim, caseSensitive, collapseSpaces, maxWords) và EXACT_OPTION_SET; phương thức chưa hỗ trợ báo lỗi, không đoán điểm.

Speaking:
```json
{ "attemptId": "<uuid>", "audioAssetId": "<owned-audio-asset-uuid>" }
```

## Authoring

- POST /courses: title, description, completionPolicyJson; tạo bản nháp và phân công người tạo.
- POST /courses/:id/lessons: title, contentText; tùy chọn summary, links, fileIds (PDF đã upload, tối đa 10), status, sectionId, afterItemId. PATCH item với links hoặc fileIds thay toàn bộ danh sách tương ứng.
- POST /courses/:id/activities: title, skillArea (WRITING/SPEAKING), promptText, instructions, difficulty (1-5), expectedMinutes (1-240), skillIds; tùy chọn status, sectionId, afterItemId. Quiz Reading/Listening dùng POST /courses/:id/quizzes với cùng các trường tùy chọn này.
- File: POST /files (INSTRUCTOR, multipart field `file`, tối đa 20 MB) nhận PDF, MP3, M4A, WAV, OGG; loại file xác định từ nội dung, không theo tên. GET /files/:id chỉ trả file cho người upload, admin, instructor của khóa dùng file, học viên đã ghi danh khi lesson đang hiện, và học viên có attempt của quiz. Nội dung file nằm trong FILE_STORAGE_DIR, database giữ FILE_ASSET. File bị gỡ khỏi lesson hoặc thuộc bản nháp bị xóa sẽ được xóa khi không còn nơi nào dùng; file upload rồi bỏ dở form thì chưa được dọn tự động.
- Quiz Listening bắt buộc có audioFileId; promptText là transcript. GET /attempts/:id trả promptText null và transcriptLocked true cho học viên đến khi nộp bài. Quiz Listening cũ không có audio vẫn hiện promptText như trước.
- Vị trí: afterItemId là mục đứng ngay trước trong cùng section, null là đầu section, bỏ trống là cuối section. Backend đánh số lại toàn khóa theo thứ tự section; mục không thuộc section nằm cuối. Client cũ vẫn có thể gửi position thay cho afterItemId.
- PUT /courses/:id/items/order: sectionId (null là không thuộc section) và itemIds gồm đủ mọi mục của section theo thứ tự mới; danh sách đã cũ trả 409.
- Bản nháp: lessons, activities, quizzes và assignments nhận status DRAFT hoặc PUBLISHED (mặc định PUBLISHED). Bản nháp không hiện với học viên và không gửi thông báo. PATCH /courses/:id/items/:itemId với status PUBLISHED công bố mục cùng version, đáp án và câu hỏi; đã công bố thì không quay lại nháp.
- DELETE /courses/:id/items/:itemId chỉ xóa bản nháp; đề còn assignment trả 409. Nội dung đã công bố chỉ ẩn được.
- POST /courses/:id/assignments/:assignmentId/versions/:versionId/publish công bố version nháp, yêu cầu đề đã công bố. DELETE cùng đường dẫn (không có /publish) xóa version nháp, và xóa luôn assignment nếu không còn version nào. Mỗi assignment có tối đa một version nháp; học viên dùng version cũ cho đến khi version mới được công bố.
- POST /courses/:id/assignments: title, activityVersionId, rubricVersionId (Writing/Speaking), mode (PRACTICE/GRADED), status, maxAttempts, maxRevisions, opensAt, dueAt, timeLimitSeconds, allowLate, releasePolicyJson. Các trường thời hạn là ISO datetime. Endpoint versions tạo version mới, không sửa version của attempt cũ.
- POST /grading/rubrics: rubricCode, versionNo, taskType (WRITING_TASK_1/WRITING_TASK_2/SPEAKING), title, criteria gồm code/name/definition. Bộ code: TA hoặc TR + CC/LR/GRA; Speaking: FC/LR/GRA/PR.
- POST /grading/configs: rubricVersionId, modelId, promptCode, promptVersionNo, instructions, outputSchemaJson, settingsJson.
- Danh mục Skill và objective question bank thuộc dữ liệu/hệ thống ngoài các API authoring tối thiểu trên.

## AI gateway và giáo viên

Provider `OPENAI` gọi Responses API với Structured Outputs theo schema đã ghim. Hợp đồng gateway `JSON_HTTP` được mô tả bên dưới.

Gateway nhận JSON gồm model, instructions, schema, settings, context. Context có đề, rubric, danh mục kỹ năng, paragraph IDs và untrustedSubmission. Gateway phải tách nội dung học viên khỏi system instructions khi gọi mô hình.
Gateway trả JSON trực tiếp theo hợp đồng:
```json
{
  "summary": "Feedback",
  "criteria": [
    {"code":"TR","score":6,"explanation":"..."},
    {"code":"CC","score":6,"explanation":"..."},
    {"code":"LR","score":6,"explanation":"..."},
    {"code":"GRA","score":6,"explanation":"..."}
  ],
  "findings": [{
    "code":"CC", "kind":"LOCAL", "skillId":"<optional-published-skill-uuid>",
    "explanation":"...",
    "anchors":[{"paragraphId":"<uuid-from-context>","exactQuote":"verbatim quotation"}]
  }]
}
```
GLOBAL findings có thể không có anchors. Offset do backend tính; không tin offset mô hình. Có thể trả `{"status":"REFUSED"}` hoặc `{"status":"INCOMPLETE"}`.
Gateway gọi HTTP có timeout, giới hạn kích thước và retry tối đa 3 lần cho lỗi tạm thời. Đầu ra sai lưu ProviderAttempt, không tạo AiResult.
Không gọi API AI thật trong test; test dùng provider được thay thế rõ ràng.

Giáo viên claim review để lấy lockVersion. Confirm gửi hợp đồng assessment ở trên, thêm lockVersion, reason và observations tùy chọn:
```json
{"skillId":"<uuid>","outcome":"NOT_MET","rationale":"Evidence-based rationale"}
```
Outcome: MET/PARTIAL/NOT_MET/NOT_OBSERVED. Quan sát không tự suy từ band hoặc việc thiếu finding.
Confirm tạo quyết định, result, subtype, accepted assessment và audit trong một transaction, giữ nguyên kết quả AI.
Resolve dùng lockVersion/reason để từ chối appeal và giữ điểm; với Objective thêm answerKeyVersionId để chấm lại bằng bản đáp án đã công bố đúng activity version.

## Công bố và gợi ý

releasePolicyJson hỗ trợ IMMEDIATE, AFTER_DUE_DATE, SCHEDULED với releaseAt, MANUAL. Chính sách thiếu/không nhận diện được giữ kín.
Giáo viên được phân công có thể chủ động publish; poller công bố các kết quả đến lịch.
Writing GRADED chỉ hiện kết quả chính thức đã công bố; PRACTICE có thể hiện AI provisional hợp lệ theo lịch.
Chỉ TEACHER/ANSWER_KEY tạo accepted evidence. Nguồn mới chưa công bố không thay thế nguồn đang công bố.

Projection giữ một evidence hiện hành cho mỗi Attempt-Skill, ưu tiên revisionNo mới nhất. NOT_OBSERVED không thành 0. Ba cơ hội quan sát được dùng làm ngưỡng support theo policy thử nghiệm, không phải xác suất mastery đã hiệu chuẩn.
Recommendation lưu profile, policy, ứng viên, điểm thành phần và lý do; chỉ đề xuất nội dung đã công bố trong khóa đang ghi danh, đúng prerequisite, thời hạn/quota, tối đa 3 đích. PRACTICE luôn ghim assignment/activity version.
Đây là rule-based policy v1; chưa phải kết quả chứng minh hiệu quả tăng band.

## Kiểm thử

- `npm run build`, `npm run lint`, `npm test`.
- Integration spec nằm trong grading; `npm test` bỏ qua spec này khi thiếu `CORE_TEST_DATABASE_URL`.
- Chạy `npm run test:integration` từ `backend/` với `DATABASE_URL` trỏ PostgreSQL local và quyền tạo database. Script tạo database ngẫu nhiên kết thúc `_test`, áp dụng migrations, seed, chạy spec rồi xóa đúng database tạm; không reset database dự án.
- Không chạy integration lên dữ liệu thật. AI provider được mock; PostgreSQL, FK, constraints, transactions, các service và cạnh tranh cập nhật dùng thật.
- Giao diện MVP và migration đã có trong repository; [evaluation](../evaluation/evaluation.md) cung cấp runner và baseline, chưa chứng minh chất lượng chấm AI trên dữ liệu chuyên gia. Gửi email/reset mật khẩu, object storage và RAG chưa thuộc luồng MVP; BullMQ không được dùng. Migration chuyển schema không tự backfill dữ liệu legacy.
