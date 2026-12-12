# IELTS Evaluator Pro

MVP luyện IELTS với ba vai trò Student, Instructor và Admin. Luồng trọng tâm: Writing Task 2 → phản hồi có dẫn chứng → giảng viên xác nhận → hồ sơ kỹ năng → bài luyện phù hợp → revision và bài mới khác chủ đề.

**Bản demo:** https://ielts-hcmut.indiasouthcentral.cloudapp.azure.com. Đăng nhập bằng các tài khoản demo bên dưới; mật khẩu được nhóm gửi riêng. Cách triển khai xem [docs/guides/deployment.md](docs/guides/deployment.md#bản-demo-trên-azure).

## Chạy local

Dùng Node.js 24 và PostgreSQL có pgvector. Có thể dùng PostgreSQL hiện có; `docker-compose.yml` cung cấp database phát triển tại cổng 5433.

```powershell
# Chỉ cần nếu chưa có PostgreSQL
docker compose up -d postgres

cd backend
npm ci
# Chỉ tạo file khi chưa có backend/.env; giữ cấu hình database đang sử dụng.
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

Sửa `backend/.env`: `DATABASE_URL` trỏ đúng database và `AUTH_TOKEN_SECRET` là chuỗi ngẫu nhiên ít nhất 32 byte. Sau đó:

```powershell
# backend
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run start:dev
```

Mở terminal khác:

```powershell
cd frontend
npm ci
npm run dev
```

Giao diện: http://localhost:5173. API: http://localhost:3000. Kiểm tra database: http://localhost:3000/health. Worker chạy cùng API khi phát triển; không cần bật thêm worker.

Không chạy migration cũ lên database có dữ liệu quan trọng nếu chưa có backup. Seed dùng upsert, giữ nguyên các bản ghi trùng và không đặt lại mật khẩu đang có.

## Tài khoản demo

Sau khi seed database mới, mật khẩu chung là `IeltsDemo123!` (hoặc `DEMO_PASSWORD` tại lúc tạo tài khoản). Seed lại không đổi mật khẩu của tài khoản đã tồn tại.

| Vai trò    | Email                        | Nơi bắt đầu                                     |
| ---------- | ---------------------------- | ----------------------------------------------- |
| Student    | `student.an@ielts.example`   | Courses → Writing Clinic; Skills and next steps |
| Student    | `student.binh@ielts.example` | Cùng khóa, hồ sơ và lịch sử riêng               |
| Instructor | `teacher@ielts.example`      | Review queue; Course authoring                  |
| Admin      | `admin@ielts.example`        | Administration; AI configuration                |

Seed gồm khóa Reading và **[Demo] Writing Clinic: evidence to transfer**, 6 kỹ năng Writing, 1 kỹ năng Reading và 6 hoạt động. Các mô tả rubric là tài liệu giảng dạy mẫu, chưa được hiệu chuẩn thành thang chấm IELTS chính thức. Bài làm, điểm và bằng chứng kỹ năng được tạo qua thao tác sử dụng; seed không giả kết quả học tập.

## Nội dung khóa học (tùy chọn)

`npm run db:seed:content` (trong `backend`, sau `db:seed`) tạo 4 khóa IELTS: Academic Reading, Academic Writing, Listening và Speaking. Mỗi khóa có 4 chương với bài giảng, video YouTube nhúng, link tới đề luyện miễn phí chính thức (British Council, ielts.org); khóa Reading và Listening có thêm 4 quiz tự chấm và 4 kỹ năng mới. Bài đọc, transcript và câu hỏi do nhóm tự soạn theo format IELTS, không sao chép đề có bản quyền. Khóa thuộc `teacher@ielts.example`. Script không tạo tài khoản; chạy lại sẽ bỏ qua khóa đã có cùng tên.

## Dữ liệu test (chỉ local/staging)

`npm run db:reset:test` (trong `backend`) **xóa toàn bộ database đang cấu hình**, chạy lại migration, seed gốc và `prisma/seed-test.ts`. Chỉ dùng với database dev; không chạy trên production. Không đặt `DEMO_GRADING_PROVIDER` khi chạy, để bài Writing đi vào hàng review của giảng viên. Seed test gọi chính các service của ứng dụng (nộp bài → giảng viên claim/confirm → công bố; quiz chấm theo đáp án), nên điểm, bằng chứng kỹ năng, thông báo và audit đều sinh từ luồng thật. Chạy lại `npm run db:seed:test` trên database đã có dữ liệu test sẽ tự dừng.

| Email                          | Vai trò    | Dùng để test                                                                                     |
| ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------ |
| `admin@ielts.example`          | Admin      | Đơn xin làm giảng viên, báo cáo về khóa học, analytics, audit log, phân công giảng viên           |
| `teacher@ielts.example`        | Instructor | Review queue (Binh chờ chấm, Chi đã claim), báo cáo chờ xử lý, thảo luận, soạn nội dung và quiz |
| `teacher.lan@ielts.example`    | Instructor | Sở hữu IELTS Listening Starter, reviewer của Writing Clinic, đã chấm bài Dung                    |
| `student.an@ielts.example`     | Learner    | Có điểm chính thức, kỹ năng, gợi ý; đã xong Reading Foundations; Continue learning; quiz sắp hạn |
| `student.binh@ielts.example`   | Learner    | Bài chờ chấm; bị chặn ghi danh Reading Intermediate vì chưa xong khóa tiên quyết                 |
| `student.chi@ielts.example`    | Learner    | Bài đang được chấm; học Listening Starter; người gửi báo cáo                                     |
| `student.dung@ielts.example`   | Learner    | Có điểm bài Transfer và một phúc khảo đang chờ                                                   |
| `student.em@ielts.example`     | Learner    | Học viên mới, chỉ học Listening Starter                                                          |
| `applicant.minh@ielts.example` | Learner    | Có đơn xin làm giảng viên đang chờ duyệt                                                         |
| `suspended@ielts.example`      | Learner    | Tài khoản bị khóa, không đăng nhập được                                                          |

Khóa học: Reading Foundations, Writing Clinic, **IELTS Reading Intermediate** (yêu cầu Foundations; có chương và bài bị ẩn; 2 quiz, một quiz hết hạn trong 24 giờ sau khi seed), **IELTS Listening Starter** (của Lan) và **IELTS Speaking Lab (draft)**.

## Bật AI thật

Backend hỗ trợ `OPENAI` qua Responses API và `JSON_HTTP` cho gateway riêng. Đặt khóa **chỉ ở server**, theo `backend/.env.example`, rồi khởi động lại API/worker. Không đưa khóa vào frontend hoặc Git.

Admin mở **Grading setup**, bấm **Set up AI** (hoặc **Change**) ở rubric Writing Task 2, chọn provider, model ID được tài khoản provider hỗ trợ và mã prompt; phiên bản prompt tự tăng. Bài nộp tiếp theo sử dụng cấu hình mới; lượt chấm cũ giữ cấu hình đã ghim. Khi chưa cấu hình AI, bài vẫn được lưu và chuyển giảng viên chấm thủ công.

OpenAI adapter sử dụng [Structured Outputs của Responses API](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). Hệ thống kiểm tra lại tiêu chí, band, skill và trích dẫn chính xác; phản hồi AI không tự trở thành kết quả chính thức hoặc bằng chứng kỹ năng. Cờ chất lượng chỉ là điều kiện chuyển giảng viên kiểm tra.

## Kiểm tra và triển khai

Toàn bộ tài liệu được liệt kê theo nhóm trong [docs/README.md](docs/README.md).

- [Hướng dẫn demo và vận hành MVP](docs/guides/mvp.md): các bước test từng vai trò, cấu hình, worker và giới hạn hiện tại.
- [Triển khai Docker/HTTPS](docs/guides/deployment.md): API, worker, frontend, migration, PostgreSQL riêng và Caddy; bản demo trên VM Azure for Students.
- [Evaluation](docs/evaluation/evaluation.md): dữ liệu dev/holdout, MAE, evidence, độ trễ/token và hai baseline recommendation.
- [Proposal](docs/proposal/proposal.md).
- [Kế hoạch hoàn thiện 23/11–13/12/2026](docs/planning/completion-plan.md): việc còn lại theo đề CO3103, phân công và mốc thời gian.

```powershell
# backend
npm test
npm run test:integration
npm run build
npm run lint
# API local đang chạy và đã seed
npm run test:smoke

# frontend
npm run build
npm run lint
node scripts/session-check.mjs
node scripts/catalog-check.mjs
node scripts/instructor-check.mjs
node scripts/student-learning-check.mjs
node scripts/course-completion-check.mjs
node scripts/discussion-check.mjs
node scripts/lms-gaps-check.mjs
```

`test:integration` tự tạo database cục bộ tên ngẫu nhiên kết thúc `_test`, áp dụng migration, seed và kiểm thử, rồi xóa đúng database tạm đó. Cần quyền tạo database; không reset database dự án. `test:smoke` đăng nhập/đăng xuất ba tài khoản demo và đọc API; hai API kỹ năng/gợi ý có thể lưu snapshot và recommendation run, không tạo bài làm hoặc dùng quota.

Mã nguồn và kiểm thử chưa thay thế việc đánh giá bằng khóa AI thật, bài chấm độc lập của chuyên gia và người học thực tế. Không có kết quả MAE hay mức tăng band thực nghiệm được khẳng định từ dữ liệu synthetic.
