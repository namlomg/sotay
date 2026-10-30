import { describe, expect, test } from "bun:test";
import { htmlToMarkdown, htmlToText, plainTextToHtml, sanitizeHtml } from "../src/shared/html.ts";

describe("lọc HTML", () => {
  test("giữ định dạng cho phép", () => {
    const html = sanitizeHtml('<p>Xin <b>đậm</b> <i>nghiêng</i></p><ul><li>một</li><li>hai</li></ul>');
    expect(html).toContain("<b>đậm</b>");
    expect(html).toContain("<i>nghiêng</i>");
    expect(html).toContain("<ul><li>một</li><li>hai</li></ul>");
  });

  test("loại script, ảnh và thuộc tính nguy hiểm", () => {
    const html = sanitizeHtml('<script>alert(1)</script><img src=x onerror=alert(1)><p onclick="x" style="color:red">ok</p>');
    expect(html).toBe("<p>ok</p>");
  });

  test("chỉ cho link http, https, mailto, tel", () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe("x");
    expect(sanitizeHtml('<a href="https://example.com?a=1&b=2" onclick="x">x</a>')).toBe(
      '<a href="https://example.com?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">x</a>',
    );
  });

  test("chỉ cho cỡ chữ hợp lệ", () => {
    expect(sanitizeHtml('<font size="5">to</font><font size="99">bad</font>')).toBe('<font size="5">to</font>bad');
  });

  test("loại nội dung svg/iframe và tự đóng thẻ", () => {
    expect(sanitizeHtml('<svg onload="alert(1)"><text>x</text></svg><iframe src="x">fallback</iframe>z')).toBe("z");
    expect(sanitizeHtml("<b><i>x</b>y</i>")).toBe("<b><i>x</i></b>y");
  });

  test("giữ text có dấu nhỏ hơn", () => {
    expect(sanitizeHtml("<p>1 < 2 & 3 > 2</p>")).toBe("<p>1 &lt; 2 & 3 &gt; 2</p>");
  });
});

describe("chuyển đổi văn bản", () => {
  test("plain text sang HTML an toàn", () => {
    expect(plainTextToHtml("a < b\nc & d")).toBe("<p>a &lt; b</p><p>c &amp; d</p>");
  });

  test("HTML sang text để tìm kiếm", () => {
    expect(htmlToText("<h2>Tiêu đề</h2><p>một <b>hai</b></p>")).toBe("Tiêu đề\nmột hai");
  });

  test("HTML sang Markdown cơ bản", () => {
    const markdown = htmlToMarkdown(
      sanitizeHtml('<h2>Tiêu đề</h2><p><b>đậm</b> và <a href="https://x">link</a></p><ul><li>một</li></ul>'),
    );
    expect(markdown).toContain("## Tiêu đề");
    expect(markdown).toContain("**đậm**");
    expect(markdown).toContain("[link](https://x)");
    expect(markdown).toContain("- một");
  });
});
