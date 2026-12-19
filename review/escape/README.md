# Đối chiếu lodash.escape 4.17.21

Phạm vi là giá trị trả về chính xác của API khi đầu vào là chuỗi JSON biểu diễn các ký tự Unicode hợp lệ. Tám ca đã khóa bao phủ chuỗi rỗng, chuỗi không cần thay đổi, HTML, thực thể có sẵn, hai kiểu dấu nháy đơn, Unicode, xuống dòng và NUL. Phép thử chưa bao phủ ép kiểu JavaScript, surrogate đơn lẻ hay toàn bộ Lodash.

- Nguồn tài liệu chính thức [Lodash escape](https://lodash.com/docs/4.17.21#escape).
- Đường gọi công khai [lodash/string](https://unpkg.com/lodash@4.17.21/string.js) → [escape.js](https://unpkg.com/lodash@4.17.21/escape.js) → [_escapeHtmlChar.js](https://unpkg.com/lodash@4.17.21/_escapeHtmlChar.js) và [toString.js](https://unpkg.com/lodash@4.17.21/toString.js). Một caller khác là [lodash/template](https://unpkg.com/lodash@4.17.21/template.js), lấy escape từ [templateSettings.js](https://unpkg.com/lodash@4.17.21/templateSettings.js) cho nội suy `<%- value %>`. Cả hai caller trên gói npm gốc đã khớp oracle ở tám đầu vào.
- Các ca công khai để đối chiếu nằm ở [test/test.js tại tag 4.17.21](https://github.com/lodash/lodash/blob/f299b52f39486275a9e6483b60a410e06520c538/test/test.js#L5500-L5533). Bài test Vitest chuyển lại các ca chuỗi tiêu biểu từ bộ QUnit.
- Oracle đóng gói 15 file từ [gói chính thức](https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz) sau khi kiểm tra SHA-512 theo [metadata npm](https://registry.npmjs.org/lodash/4.17.21). Giấy phép MIT của gói nằm trong [LICENSE.lodash](LICENSE.lodash).

Hai bản Go đều qua bốn ca smoke với đáp án viết riêng. Bản `bad` đổi `&#39;` thành `&#x27;`, cùng ký tự khi HTML được giải mã nhưng khác chuỗi chính xác mà caller nhận. Oracle Lodash bắt hai sai lệch ở tám ca đã khóa. Bản `good` khớp cả tám ca. Đầu vào bổ sung `Mẹ bảo 'đợi' & đi` cũng phân biệt hai bản.

Giá trị SHA-256 của hợp đồng trước khi sửa mã là `6ffab0a86d668ef85d21d29d9b4d7d58b0feeb501a5442c9fcee3f89d676f166`. Giữ nguyên octet xuống dòng khi kiểm tra lại.

## Tái hiện

Từ thư mục gốc của REWA, sau khi cài dependencies qua `npm ci`:

```sh
node scripts/review/rebuild-escape.mjs --check
npx --no-install vitest run tests/rewa/escape.test.ts
```

Lệnh rebuild ghi lại oracle và giấy phép nếu bỏ `--check`. Lệnh cần Node, esbuild từ lockfile, `tar` và truy cập npm registry. Dùng `oracle.cjs` đã đóng gói để replay ngoại tuyến.

Có thể gọi runner Go độc lập bằng cách tạo thư mục tạm chứa `go.mod` khai báo `module review`, copy `main.go` vào gốc và một bản `escape.go` vào `port/`. Chạy `go run .` và truyền mảng JSON vào stdin. Với `[{"op":"escape","value":"O'Connor"}]`, sau khi giải mã JSON, kết quả kỳ vọng là `[["O&#39;Connor","",""]]`. Bản lỗi trả `[["O&#x27;Connor","",""]]`.
