<div align="center">

<img src="site/assets/rewa.png" alt="REWA" width="104" height="104">

# REWA: Rewrite Anything

**Đổi ngôn ngữ, giữ nguyên cách chương trình hoạt động.**

Bạn nói với agent muốn viết lại phần nào. REWA chạy bản mới và bản gốc, tìm lời gọi cho ra kết quả khác rồi tạo bài kiểm thử để bạn dùng lại.

<p><a href="README.md">English</a> · Tiếng Việt</p>

<img src="site/assets/claude-date-fns.gif" alt="Claude Code uses REWA to repair the date-fns Go port and verify the result" width="900">

</div>

## Bắt đầu

Cần Node.js 22 trở lên. Mở terminal trong thư mục dự án và chạy

~~~sh
npx rewa-agents setup
~~~

Chọn agent, xem những tệp sẽ thay đổi rồi xác nhận. Mở lại agent và thử nhắn

> Dùng REWA chuyển hàm escape của Lodash sang Go. Thử gọi hai lần với cùng một đoạn HTML và giữ lại bản chạy đúng.

[Xem các agent đã thử](docs/agents.md) · [Tự tạo gói từ mã nguồn](#chạy-thử)

## Hai lần gọi, một lỗi bộ nhớ đệm

Bản Rust của hàm chuyển ký tự HTML cho kết quả đúng trên **224/224** ví dụ đã ghi. REWA gọi lại hàm với đúng chuỗi vừa dùng.

| Lần gọi | Đầu vào | Kết quả |
| --- | --- | --- |
| Lần đầu | `<b>A&B</b>` | `&lt;b&gt;A&amp;B&lt;/b&gt;` |
| Lần hai | `<b>A&B</b>` | `<b>A&B</b>` |

Bộ nhớ đệm trả về chuỗi gốc ở lần gọi thứ hai. [Bài kiểm thử Rust do REWA tạo](bench/upstream-compare/rust-hh/rewa_regression.rs) tái hiện lỗi trên bản cũ và chạy qua trên bản đã sửa.

[Tài liệu](https://rewriteanything.tech/) · [Preview](https://preview.twinport.pages.dev/)

## Thử với dự án của bạn

**Chạy thử với Claude Code hoặc Codex**

> Trong thư mục trống, chạy `npx rewa-agents demo`. Cho tôi xem đầu vào gây lỗi, kết quả mong đợi, kết quả thực tế và đường dẫn đến bản kiểm tra đã xác minh.

**Sửa bản Go trong GIF**

> Trong repo REWA, sao chép review/date/bad sang thư mục port mới. Chạy bộ kiểm tra date. Chỉ sửa hàm định dạng Go, chạy lại và xác minh kết quả. Cho tôi xem phần code đã đổi.

**Chuyển một hàm sang Rust**

> Dùng REWA chuyển hàm xử lý HTML sang Rust. Thử cả emoji và hai lần gọi liên tiếp với cùng đầu vào. Nếu có sai khác, giữ lại bài kiểm thử.

**Nâng cấp Node.js**

> Chạy bản gốc trên Node 22 và 24. So sánh bản sửa trên Node 24. Chỉ ra kết quả nào thay đổi do phiên bản Node.

**Kiểm tra bản sửa của agent**

> Giữ lại bản Go đang chạy đúng. Chạy bản mới trên cùng các đầu vào và chỉ ra trường hợp nào có kết quả khác.

## Xem thử trong terminal

Nếu máy có Go, chạy ví dụ có sẵn.

```bash
npx rewa-agents demo
```

REWA tìm lỗi, chạy bài kiểm thử vừa tạo rồi xác minh lại bản sửa. Bạn có thể chạy bài kiểm thử đó trực tiếp trong dự án.

## Kết quả đo

Trên cùng **31 bản Go**, lịch kiểm tra thích ứng đưa ra cùng kết luận với lịch đầy đủ và giảm **11.312 lượt gọi**. Cả sáu bản đối chứng đúng đều qua.

[Xem cách đo và kết quả](https://rewriteanything.tech/docs/benchmark/) · [Hướng dẫn lệnh](https://rewriteanything.tech/docs/parity-engine/) · [Danh sách agent](https://rewriteanything.tech/docs/catalog/)

Mỗi kết quả áp dụng cho mã nguồn, môi trường, đầu vào và thứ tự gọi đã kiểm tra. Chỉ chạy mã bạn tin cậy.

[Đóng góp](CONTRIBUTING.md) · [Giấy phép MIT](LICENSE)
