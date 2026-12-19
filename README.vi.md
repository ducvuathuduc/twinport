# REWA — Rewrite Anything

[English](README.md) · Tiếng Việt · [@vtech_studio](https://x.com/vtech_studio)

REWA giúp bạn kiểm một bản port trước khi đưa vào sử dụng. Nó chạy lại đầu vào đã ghi từ chương trình gốc, chỉ ra câu trả lời bị lệch và đưa cho coding agent lệnh để tái hiện lỗi.

## Thử beta trên máy

Nếu đã cài gói npm beta, chạy `rewa project --help`. Với manifest của nhóm, dùng `rewa project --manifest project.json --sha256 <mã-băm-đã-duyệt> --json`. Lấy mã băm từ người duyệt. Mã thoát 0 là đạt, 1 là có sai lệch, 2 là lỗi đầu vào, 3 là thiếu bằng chứng và 4 là bằng chứng không còn hợp lệ.

Để chạy ví dụ dưới đây, mở thư mục **mã nguồn beta**. Gói npm chỉ chứa công cụ, không kèm kịch bản và ví dụ. Dùng Node.js 22 trở lên, Git và Go 1.23 trở lên. Nếu Go nằm ngoài PATH, hãy truyền đường dẫn tệp thực thi qua `GO_BIN` cho cả máy chủ MCP.

~~~bash
npm ci
npm run rewa:demo
npm run rewa:project
~~~

Bản port đã sửa vượt qua hai phép kiểm của `isValid` trên dữ liệu đã ghi. Kết quả cấp dự án vẫn là `INCOMPLETE` vì `FORMAT-THROW-001` thiếu dữ liệu đối chiếu từ mã gốc. [Cách kiểm tra cấp dự án](docs/project.md)

## Dùng với coding agent

Chọn [một lệnh cho Codex hoặc Claude Code](README.md#setup-and-run) để tải `rewa-mcp` từ npm. Dùng `rewa-mcp@0.1.0` trong lệnh nếu muốn ghim phiên bản trong tài liệu này. Cần Node.js 22 trở lên và CLI của agent. Sau khi đăng ký, mở phiên chat mới và yêu cầu agent dùng REWA để liệt kê các cặp ngôn ngữ được hỗ trợ.

Engine hỗ trợ TypeScript → Go, Python → Go, JavaScript → TypeScript và Python → TypeScript ở cấp hàm. Bộ ví dụ có đầy đủ contract, receipt và graph dùng TypeScript → Go.

## Thử trên một bản port thật

Bản Go của hàm `date-fns/isValid` vượt qua năm test của nó. Tuy nhiên, với đầu vào `1e21`, TypeScript trả `false`, còn bản Go ban đầu trả `true`. Lệnh `check` cho biết ca nào sai. Lệnh `verify` kiểm lại bản code mà bạn định chấp nhận.

Relate lưu quan hệ giữa caller, hàm được gọi, bản port và lần replay trong [một file](examples/date-fns-isvalid/rewa.rl). Từ caller `format`, bạn có thể tìm ca cần chạy tiếp và thấy hành vi ném lỗi nào chưa được kiểm. Chỉ với một truy vấn Cypher, từ một ca lỗi duy nhất (năm 0001) graph chỉ ra cả 8 hàm date-fns gọi tới `isValid` cần được kiểm tra, đồng thời loại các cạnh đoán (seeded) và cạnh đã cũ (stale) nhờ thuộc tính trên từng cạnh. [Chạy ví dụ](README.md#setup-and-run) · [Xem dữ liệu](examples/date-fns-isvalid/README.md)

## Một lỗi ở nơi sử dụng package

Trong thử nghiệm `escape-html`, hàm đã khớp 135/135 ca nhưng package cài xong chỉ đạt 2/12 phép thử của ứng dụng CommonJS. Sửa một dòng export đưa kết quả lên 12/12. [Xem cách tái lập](examples/package-boundary/README.md).

REWA dùng [giấy phép MIT](LICENSE). Báo lỗi qua [GitHub Issues](https://github.com/ducvuathuduc/twinport/issues).
