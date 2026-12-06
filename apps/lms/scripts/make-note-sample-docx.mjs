// Generates public/samples/lecture-note-sample.docx: the sample lecture
// note written the Word way, with heading styles (Heading 1 = section,
// Heading 2 = lesson, Heading 3 = heading in a lesson), real bulleted and
// numbered lists, and a linked YouTube video. No dependencies: the .docx
// (a zip of XML files) is built here.
// Run: node scripts/make-note-sample-docx.mjs
import { writeFileSync } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";

const VIDEO = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

// [style, text]. Styles: title, note, h1, h2, h3, video (linked words), p, bullet, num
const NOTE = [
  ["title", "CSC 101 Introduction to Computing"],
  ["note", "Sample Word note for Maideen LMS. Use Heading 1 for each section, Heading 2 for each lesson and Heading 3 for headings inside a lesson. Replace the text and links with your own."],
  ["h1", "Introduction to Computers"],
  ["video", "Watch the section video"],
  ["p", "This section explains what a computer is, the main parts of a computer system and how computers have changed over time. Text placed here, before the first Heading 2, becomes the section's Introduction lesson."],
  ["h2", "What is a computer?"],
  ["video", "Watch: what is a computer"],
  ["p", "A computer is an electronic device that accepts data as input, processes it according to a set of instructions called a program, stores the results and produces output. Every computer, from a phone to a supercomputer, follows this input-process-output cycle."],
  ["h3", "Characteristics of a computer"],
  ["bullet", "Speed: modern processors carry out billions of instructions every second."],
  ["bullet", "Accuracy: given correct data and instructions, results are correct every time."],
  ["bullet", "Storage: large amounts of data can be kept and found again quickly."],
  ["bullet", "Diligence: a computer does not get tired or lose concentration."],
  ["h2", "Components of a computer system"],
  ["p", "A computer system has three parts that work together: hardware, software and people (users). Hardware is the physical equipment. Software is the set of programs that tell the hardware what to do."],
  ["num", "Input devices, such as the keyboard, mouse and scanner."],
  ["num", "The system unit, which holds the processor (CPU) and main memory (RAM)."],
  ["num", "Output devices, such as the monitor and printer."],
  ["num", "Storage devices, such as hard disks, SSDs and flash drives."],
  ["h1", "Number Systems"],
  ["p", "Computers store all data as numbers. This section introduces the number systems used in computing and how to convert between them."],
  ["h2", "The binary number system"],
  ["video", "Watch: binary numbers"],
  ["p", "Binary is a base-2 number system that uses only the digits 0 and 1. Each digit is called a bit. Eight bits make a byte. Computers use binary because their electronic circuits have two states, on and off."],
  ["h2", "Converting decimal to binary"],
  ["p", "To convert a decimal number to binary, divide it by 2 repeatedly and record the remainders. Reading the remainders from the last to the first gives the binary number. For example, 13 in decimal is 1101 in binary."],
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const run = (text, props = "") => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const STYLE_ID = { title: "Title", h1: "Heading1", h2: "Heading2", h3: "Heading3" };

const body = NOTE.map(([style, text]) => {
  if (STYLE_ID[style]) return `<w:p><w:pPr><w:pStyle w:val="${STYLE_ID[style]}"/></w:pPr>${run(text)}</w:p>`;
  if (style === "note") return `<w:p>${run(text, "<w:i/><w:color w:val=\"666666\"/>")}</w:p>`;
  if (style === "video") return `<w:p>${run("Video: ")}<w:hyperlink r:id="rIdVideo">${run(text, '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink></w:p>`;
  if (style === "bullet" || style === "num") {
    return `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${style === "bullet" ? 1 : 2}"/></w:numPr></w:pPr>${run(text)}</w:p>`;
  }
  return `<w:p>${run(text)}</w:p>`;
}).join("");

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const heading = (id, name, size, level) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>${level === null ? "" : `<w:outlineLvl w:val="${level}"/>`}</w:pPr>` +
  `<w:rPr><w:b/><w:color w:val="1F2937"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
const level = (fmt, text) =>
  `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>` +
  (fmt === "bullet" ? '<w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr>' : "") +
  "</w:lvl>";

const files = {
  "[Content_Types].xml":
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>',
  "_rels/.rels":
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  "word/_rels/document.xml.rels":
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    `<Relationship Id="rIdVideo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(VIDEO)}" TargetMode="External"/></Relationships>`,
  "word/document.xml":
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}` +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>',
  "word/styles.xml":
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>` +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    heading("Title", "Title", 40, null) +
    heading("Heading1", "heading 1", 32, 0) +
    heading("Heading2", "heading 2", 26, 1) +
    heading("Heading3", "heading 3", 23, 2) +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="720"/></w:pPr></w:style>' +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1D4ED8"/><w:u w:val="single"/></w:rPr></w:style></w:styles>',
  "word/numbering.xml":
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>` +
    `<w:abstractNum w:abstractNumId="0">${level("bullet", "")}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1">${level("decimal", "%1.")}</w:abstractNum>` +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>',
};

// A plain zip (deflate), enough for Word, Google Docs, LibreOffice and mammoth.
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.from(content, "utf8");
    const packed = deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 10); // time/date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

writeFileSync(new URL("../public/samples/lecture-note-sample.docx", import.meta.url), zip(files));
console.log("wrote sample Word note");
