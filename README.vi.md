# REWA · Rewrite Anything

Một bản Go có thể ném đúng loại lỗi nhưng sai thông báo mà ứng dụng đang dùng. REWA chạy bản gốc và bản Go trên cùng đầu vào, ghi lại điểm khác và kiểm tra lại đúng thư mục sau khi sửa.

## Thử beta

Cần Node.js 22+ và Go 1.23+ trên PATH. Từ thư mục mã nguồn beta, chạy

```sh
npm ci
npm run build
node dist/rewa-cli.js review --example bad
node dist/rewa-cli.js review --example good --input 1e21
```

Lệnh đầu tiên kiểm tra bản sai, trả mã 1. Ba lượt trong 153 lượt trả `Invalid date` thay vì `Invalid time value`. Lệnh sau kiểm tra bản sửa và thêm đầu vào của anh. Chạy lại lệnh có `--verify` mà REWA in ra để xác nhận đúng ứng viên.

Với file beta trong thư mục trống, chạy

```sh
npm install ./rewa-mcp-0.2.0-beta.1.tgz
npx --no-install rewa review --suite escape --example bad
```

Bản Lodash thử nghiệm trả chuỗi mã hóa dấu nháy khác bản gốc. Xem [các ca đã khóa](review/escape/README.md) và [cách dùng với agent](review/README.md). Gói công khai `rewa-mcp@0.1.0` chưa có `review`.

## Phạm vi

Hai ví dụ Go kiểm tra hành vi đã ghi rõ. Bản date-fns chỉ thử `isValid` và `format` với mẫu `yyyy-MM-dd` ở UTC. Các ca có thể trùng. Chỉ chạy mã tin cậy trên máy chính. Với mã lạ hãy dùng môi trường cô lập riêng.

Chạy `npm run rewa:demo` để xem [hợp đồng lịch sử](https://github.com/ducvuathuduc/twinport/blob/5f15ae9222a44d8387e40a01f5101986a94c4d77/examples/date-fns-isvalid/README.md) và graph Relate. Lệnh này cần Git và mạng. Bản lịch sử vẫn báo thiếu oracle cho caller.

[English](README.md) · [MIT](LICENSE)
