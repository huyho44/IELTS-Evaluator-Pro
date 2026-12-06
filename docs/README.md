# Tài liệu IELTS Evaluator Pro

Mục lục toàn bộ tài liệu của dự án, chia theo nhóm. Cách chạy local và danh sách tài khoản demo nằm ở [README gốc](../README.md). Tài liệu thiết kế giao diện nằm ở [design-system/](../design-system/ielts-evaluator-pro/MASTER.md), vì skill thiết kế và `frontend/src/index.css` tham chiếu tới đường dẫn đó.

| Thư mục | Nội dung |
|---|---|
| [proposal/](proposal/) | Đề xuất dự án |
| [planning/](planning/) | Kế hoạch hoàn thiện, phân công, mốc thời gian |
| [guides/](guides/) | Hướng dẫn demo, vận hành, triển khai |
| [architecture/](architecture/) | Kiến trúc và module backend |
| [database/](database/) | Mô hình dữ liệu, EERD, ghi chú schema |
| [evaluation/](evaluation/) | Phương pháp đánh giá và kết quả |
| [testing/](testing/) | Biên bản kiểm thử |
| [reports/](reports/) | Mã nguồn LaTeX của các báo cáo |

## Đề xuất và kế hoạch

- [proposal/proposal.md](proposal/proposal.md): đề xuất dự án.
- [planning/completion-plan.md](planning/completion-plan.md): kế hoạch hoàn thiện 23/11–13/12/2026 theo đề CO3103.

## Hướng dẫn

- [guides/mvp.md](guides/mvp.md): kịch bản demo theo từng vai trò, cấu hình AI, worker và các giới hạn hiện tại.
- [guides/deployment.md](guides/deployment.md): triển khai bằng Docker Compose và Caddy (HTTPS); bản demo trên VM Azure for Students.
- [guides/demo-lessons.md](guides/demo-lessons.md): dữ liệu demo cho Courses/Lessons.

## Kiến trúc và dữ liệu

- [architecture/core-modules.md](architecture/core-modules.md): các module `auth`, `courses`, `submissions`, `grading`, `reviews`, `recommendations`.
- [database/database-business-description.md](database/database-business-description.md): mô tả nghiệp vụ của từng nhóm bảng.
- [database/schema-notes.md](database/schema-notes.md): giới hạn của Prisma schema và trách nhiệm của service/worker.
- [database/eerd/data-dictionary.md](database/eerd/data-dictionary.md) và [database/eerd/data-model.pdf](database/eerd/data-model.pdf): từ điển dữ liệu và sơ đồ EERD.

## Đánh giá và kiểm thử

- [evaluation/evaluation.md](evaluation/evaluation.md): dữ liệu dev/holdout, MAE, evidence, độ trễ/token và baseline cho recommendation.
- [evaluation/results/](evaluation/results/): kết quả B3 (`b3-results.md`) và các báo cáo chạy trên fixture synthetic. Các file synthetic chỉ chứng minh pipeline chạy được, không phải số đo độ chính xác.
- [testing/mvp-checks-2026-10-30.md](testing/mvp-checks-2026-10-30.md): biên bản kiểm tra MVP ngày 30/10/2026.
- [testing/interim-student-checks.md](testing/interim-student-checks.md): kiểm tra luồng student/auth cho báo cáo giữa kỳ.

## Báo cáo

- [reports/interim/](reports/interim/): các section LaTeX của báo cáo giữa kỳ. Biên dịch trong thư mục này để `figures/section4/` được tìm thấy.

## Quy ước

- Tên file dùng chữ thường, nối các từ bằng gạch ngang (kebab-case).
- Tài liệu mới đặt vào thư mục cùng nhóm và thêm một dòng vào mục lục này.
- Link giữa các tài liệu dùng đường dẫn tương đối.
