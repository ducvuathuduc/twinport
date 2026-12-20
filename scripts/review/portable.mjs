import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
if (process.argv.length !== 3) throw Error("Specify a new output folder.");
const target = resolve(process.argv[2]);
mkdirSync(target);
const files = [
  "LICENSE","try.mjs","skills/rewa-review/SKILL.md",
  "dist/rewa/canonical.js","dist/rewa/review.js","dist/rewa/sequence.js","dist/rewa/escape-targets.js","dist/rewa/cargo.js","dist/rewa/cargo-deps.js","dist/rewa/handoff.js",
  "review/brand.svg","review/README.md","review/more.json",
  "review/date/LICENSE.md","review/date/result.svg","review/escape/LICENSE.lodash",
  "review/escape/README.md","review/escape/cache/escape.go",
  ...["date","escape"].flatMap(suite => ["main.go","contract.json","oracle.cjs",
    ...["good","bad"].flatMap(id => (suite==="date"?["format.go","isvalid.go"]:["escape.go"]).map(f=>id+"/"+f))
  ].map(f=>"review/"+suite+"/"+f)),
  ...["README.md","Reference.cs","Recovered.cs","Runner.cs","runner.go","run.mjs"].map(f=>"examples/recovered/"+f),
];
for (const file of files) {
  const dest=join(target,file);
  mkdirSync(dirname(dest),{recursive:true});
  copyFileSync(join(root,file),dest);
}
writeFileSync(join(target,"package.json"),JSON.stringify({private:true,type:"module"})+"\n");
writeFileSync(join(target,"README.md"),`# REWA · Rewrite Anything

![REWA checks a repeated call](review/brand.svg)

From this folder run **node try.mjs** with Node 22+ and Go 1.23+. No package installation, agent account or network connection is needed. The example compares a faulty Go cache with Lodash, saves a regression test under runs and verifies a supplied repair. Use a writable folder.

- [Review a trusted Go package](review/README.md) with **node try.mjs escape PORT** or **node try.mjs date PORT**. Only the portable commands in the guide work here.
- [Test a reconstructed C# rule](examples/recovered/README.md) with **node try.mjs --charge 1751 --bench** on Windows with the .NET Framework C# compiler.
- **node try.mjs --help** lists options. The full source checkout includes MCP, the CLI handoff command, oracle rebuild scripts and tests. This folder contains the portable subset.

## Tiếng Việt

Chạy **node try.mjs** để xem lỗi bộ nhớ đệm ở lần gọi thứ hai. Chạy **node try.mjs --charge 1751 --bench** cho ví dụ C# sang Go trên Windows. Chỉ dùng mã tin cậy. Kết quả áp dụng cho đúng đầu vào đã chạy.
`);
console.log("REWA portable",files.length+2,"files in",target);
