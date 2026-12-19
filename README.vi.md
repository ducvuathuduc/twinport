# REWA · Rewrite Anything

Agent viết bản chuyển đổi. REWA chạy lại hành vi cũ và mới, chỉ ra lần gọi sai rồi tạo test Go khi lỗi phụ thuộc thứ tự tái hiện được.

## Chạy thử

Mở thư mục portable hoặc bản đã build. Cần Node 22+ và Go 1.23+.

~~~sh
node try.mjs
~~~

Bản Go mẫu xử lý đúng từng chuỗi trong bảng. Gọi hai lần với cùng HTML thì bộ nhớ đệm trả về chuỗi chưa mã hóa. REWA in kết quả, ghi test vào thư mục runs, kiểm tra bản sửa có sẵn rồi xác minh lại. Không gọi model.

## Chọn việc cần làm

- [Kiểm tra thư mục Go của anh](review/README.md) với date-fns hoặc Lodash. Chỉ chạy mã tin cậy.
- [Thử C# phục dựng sang Go trên Windows](examples/recovered/README.md) với một quy tắc tính phí. Tách riêng bản tham chiếu, bản phục dựng và bản Go.
- [Tìm CLI, MCP, skill và tài liệu](docs/README.md). Gói npm công khai rewa-mcp@0.1.0 chưa có review hoặc handoff.

Twinport là tên cũ còn trong dữ liệu, định danh tương thích và benchmark. Một kết quả khớp chỉ áp dụng cho những ca đã chạy.

[English](README.md) · [MIT](LICENSE)
