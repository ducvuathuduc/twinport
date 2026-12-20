<div align="center">

<img src="https://raw.githubusercontent.com/ducvuathuduc/twinport/5f15ae9222a44d8387e40a01f5101986a94c4d77/docs/assets/readme/logo.png" alt="Biểu tượng pixel REWA màu hồng và tím trên nền tối" width="104">

# REWA: Rewrite Anything

**Bạn nói với agent muốn viết lại phần nào. REWA so sánh với bản gốc và chỉ ra ví dụ làm kết quả thay đổi.**

<p><a href="README.md">English</a> · Tiếng Việt</p>

<img src="review/brand.svg" alt="REWA · Rewrite Anything. Một lời gọi lặp trả HTML thô thay vì chuỗi đã escape." width="900" />

</div>

## Bắt đầu

Cần Node.js 22 trở lên. Mở terminal trong thư mục chứa gói beta và chạy

~~~sh
npx -y ./rewa-mcp-0.2.0-beta.1.tgz setup
~~~

Chọn agent, xem những tệp sẽ thay đổi rồi xác nhận. Mở lại agent và thử nhắn

> Dùng REWA chuyển hàm escape của Lodash sang Go. Thử gọi hai lần với cùng một đoạn HTML và giữ lại bản chạy đúng.

[Xem các agent đã thử](docs/agents.md) · [Tự tạo gói từ mã nguồn](#chạy-thử)

## REWA bắt được gì

Một bản Go của Lodash `escape` khớp cả 9 dòng của bảng gốc. Gọi hai lần với cùng một đoạn HTML thì bộ nhớ đệm trả lại nguyên đầu vào:

~~~text
REWA   FAILED
9/9 table rows matched
Failing sequence   2 calls, reduced from 2 (1-minimal)
Calls      ["<b>A&B</b>","<b>A&B</b>"]
Expected   ["&lt;b&gt;A&amp;B&lt;/b&gt;","",""]
Actual     ["<b>A&B</b>","",""]
Go regression test   runs/review-…/rewa_regression_test.go   (fails on this candidate)
~~~

Cùng lượt review đó cũng làm trượt bản port chỉ sai ở lần lặp thứ ba, chỉ sai ở hai lời gọi đầu của tiến trình, chỉ sai sau lời gọi thứ 37 hoặc chỉ in ra stderr. Các bản REWA trước đều cho những bản này qua. Bản port đúng vẫn qua, và receipt cho người duyệt chạy lại toàn bộ phép kiểm trên đúng các file sắp merge.

## Chạy thử

Cần Node 22+ và bộ công cụ của ngôn ngữ đích. Trong thư mục mã nguồn, chạy:

~~~sh
npm ci
npm run build
npm pack
npx -y ./rewa-mcp-0.2.0-beta.1.tgz demo
node dist/rewa-cli.js review --suite escape --target rust --example bad
~~~

Để kiểm tra Rust nhiều module, chạy `node dist/rewa-cli.js review --suite integer --target cargo --example bad`. Mẫu lỗi trả mã 1. Đổi `bad` thành `good` rồi chạy lệnh xác minh được in ra. Thay `rust` bằng `python` hoặc `go` để thử ngôn ngữ khác. Lệnh `node try.mjs` chạy ví dụ Go.

<details>
<summary>Cấu hình thủ công và chạy kiểm tra riêng</summary>

## Dùng với coding agent

Chọn một lệnh phù hợp với host trong dự án đã cài gói beta. Dùng đường dẫn tuyệt đối nếu host chạy ở nơi khác.

~~~sh
codex mcp add rewa-beta -- node node_modules/rewa-mcp/dist/mcp/rewa-mcp.js --approve
claude mcp add rewa-beta -- node node_modules/rewa-mcp/dist/mcp/rewa-mcp.js --approve
~~~

> [!WARNING]
> `--approve` cho phép chạy mã trên máy. Chỉ kiểm tra mã tin cậy.

Dùng [skill review](skills/rewa-review/SKILL.md) hoặc yêu cầu agent chuyển Lodash escape sang Rust ở port/port.rs, gọi review với suite escape, target rust và candidate port rồi xác minh receipt mới sau khi sửa. Đọc `decision` và `exitCode` ngay cả khi MCP trả `status: "ok"`.

<details>
<summary>Gói MCP đã phát hành · chỉ có các tool cũ</summary>

Bản npm `rewa-mcp@0.1.0` có trước review, project và handoff. Các lệnh sau đăng ký bản đó, không cấp quyền chạy mã:

~~~sh
codex mcp add rewa -- npx -y rewa-mcp@0.1.0
claude mcp add rewa -- npx -y rewa-mcp@0.1.0
~~~

</details>

## Review bản port Go của anh

Đặt bản port vào một thư mục phẳng, package `port`, rồi chạy

~~~sh
node dist/rewa-cli.js review --suite date --candidate path/to/port --challenge private.json --json
~~~

File challenge chứa đầu vào agent chưa thấy và có thể liệt kê các chuỗi lời gọi bắt buộc chạy đủ. Mã thoát: 0 qua, 1 sai, 2 sai cách dùng, 3 chưa đủ bằng chứng, 4 bằng chứng không hợp lệ. Chép test được tạo vào package rồi chạy `go test -count=1 -run '^TestREWASequence$' .` để tái hiện không cần REWA. Để kiểm nhiều contract do chủ dự án ghim cùng lúc, dùng [`rewa project`](docs/project.md).

</details>

## Cách REWA hoạt động

1. **Ghim** nguồn: oracle đóng gói, mã băm, caller công khai và các quan sát phải khớp.
2. **Build** candidate trong bản sao tạm, tắt tải module và cgo, chỉ còn stdout và stderr là kênh phụ.
3. **So sánh** giá trị trả về, lớp lỗi, thông điệp và output trên bảng, trên các phiên tiến trình mới, trên chuỗi của người duyệt và trên luồng chạy dài, rồi rút gọn sai khác đầu tiên.
4. **Xác minh** bằng cách chạy lại mọi thứ từ receipt trên đúng các file sắp merge.

## Hỗ trợ đến đâu

| Khả năng | Mức | Ở đâu |
| --- | --- | --- |
| Rust và Python cho Lodash `escape` | Thử nghiệm, một file | [CLI và MCP](review/README.md#rust-and-python) |
| Bản Go của Lodash `escape` và date-fns `format`/`isValid` (UTC) | Beta, có test | `review` qua CLI, MCP, portable |
| Chuỗi trong tiến trình mới và luồng dài, chuỗi của người duyệt, rút gọn ddmin, test Go gốc | Beta, có test | `review` |
| Receipt gắn với file, đầu vào, lịch chạy và toolchain | Beta, có test | `review --verify`, MCP `verify` |
| Manifest dự án do chủ ghim, nhiều contract, chạy lại độc lập mọi kết quả qua | Beta, có test | `project` qua CLI và MCP |
| Contract TypeScript → Go từ trace đã ghi | Beta | `check`, `verify` |
| Quy tắc C# `Charge` phục dựng → bản xem trước Go | Chưa xác minh khi thiếu kết quả của bản gốc | `handoff` |
| Engine parity TypeScript hoặc Python → Go, JavaScript hoặc Python → TypeScript | Bản phát hành cũ | CLI và MCP `twinport` |
| Thư viện và workspace Rust | Chọn package, dùng thư viện nội bộ và crate bên ngoài đã lưu trong vendor | [Cargo](review/README.md#cargo-libraries) |
| Phép nhân cộng số nguyên chính xác | Rust, Cargo và Python | [Kiểm tra biên](review/README.md#exact-integer-arithmetic) |
| Nâng cấp Node.js | So cùng một tệp trên hai phiên bản Node rồi kiểm tra bản sửa | [Hướng dẫn](docs/upgrade.md) |

## Bằng chứng

Thử Step 5 trên 12 hàm JavaScript cho kết quả hòa sau một lượt sửa. Mỗi bên qua tám bài. [Cách đo và vòng sửa tiếp theo](docs/benchmark-plan.md#step-5-paired-pilot).

Dùng `npm run benchmark:agents` từ repo đã build để chấm lại mười bản Rust do hai agent viết cho năm hàm JavaScript. [Cách chấm](docs/benchmark-plan.md#agent-written-ports).

Chạy `npm run benchmark` từ bản đã build để thử ba ngôn ngữ với cùng các lỗi cài trước. [Cách đo](docs/benchmark-plan.md).

Ở lượt đo trước trên 31 candidate escape cố định (25 sai, 6 đúng), REWA bắt 22 bản sai và không đánh trượt bản đúng nào; hai bản trước bắt 11 và 5. Script ngẫu nhiên cùng ngân sách trong tiến trình mới cũng bắt 22; Go Anything v0.4.2 bắt 22 khi nhận lịch chạy của REWA và 7 khi chỉ có bảng. [Phương pháp, sổ ghi và toàn bộ kết quả](bench/fixed-candidates/README.md). Script ngẫu nhiên với cùng ngân sách cũng bắt được phần lớn lỗi trạng thái. Phần REWA thêm được, đã đo, là chuỗi rút gọn, test Go thất bại trên candidate và receipt chạy lại được. Các case study cũ nằm trong [README tiếng Anh](README.md#evidence).

## Tài liệu

[Bản đồ tài liệu](docs/README.md) · [Review bản port Go](review/README.md) · [Kiểm cả dự án](docs/project.md) · [Kiến trúc và mô hình tin cậy](docs/architecture.md) · [Kế hoạch benchmark](docs/benchmark-plan.md) · [Lộ trình](docs/roadmap.md)

## Giới hạn

- Kết quả qua chỉ áp dụng cho đầu vào, chuỗi và caller đã liệt kê. Không phải tương đương hành vi, không phải duyệt cả dự án.
- Các bộ kiểm tra đi kèm gồm escape, ngày tháng, số nguyên và phân loại số dấu phẩy động.
- Bộ dò câu trả lời viết sẵn có thể bỏ sót lỗi. Nên giữ riêng một số ca kiểm tra.
- Lỗi trạng thái cần lịch sử dài hơn hoặc khác lịch chạy có thể lọt; `coverage` và `limits` ghi rõ phần đã chạy.
- Bản Go không hỗ trợ goroutine, channel, timer hay đọc stdin. Rust và Python chỉ dùng với mã đồng bộ, tin cậy.
- Review cô lập file, biến môi trường và tiến trình, không cô lập hệ điều hành hay mạng. Chạy mã lạ trên máy dùng một lần.
- Receipt không ký. Xác minh là chạy lại phép kiểm, không chứng minh ai viết mã.

## Đóng góp

[Thêm adapter](review/README.md#add-an-adapter) kèm bản port đúng, đối chứng sai và một lỗi trạng thái. [Báo sai khác tái hiện được](https://github.com/ducvuathuduc/twinport/issues). Xem [CONTRIBUTING.md](CONTRIBUTING.md) và [SECURITY.md](SECURITY.md).

## Giấy phép

[MIT](LICENSE). Mỗi nguồn đóng gói giữ giấy phép gốc.
