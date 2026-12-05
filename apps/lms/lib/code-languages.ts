// Languages offered for coding questions. `judge0Id` is the language id in
// Judge0 CE; `monaco` is the Monaco editor's language name.

export const CODE_LANGUAGES = {
  python: {
    label: "Python 3",
    judge0Id: 71,
    monaco: "python",
    starter: "# Read input with input() and print the answer\nname = input()\nprint(f\"Hello, {name}!\")\n",
  },
  javascript: {
    label: "JavaScript (Node.js)",
    judge0Id: 63,
    monaco: "javascript",
    starter:
      "// Read all of standard input, then print the answer\nconst input = require(\"fs\").readFileSync(0, \"utf8\").trim();\nconsole.log(`Hello, ${input}!`);\n",
  },
  java: {
    label: "Java",
    judge0Id: 62,
    monaco: "java",
    starter:
      "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        String name = in.nextLine();\n        System.out.println(\"Hello, \" + name + \"!\");\n    }\n}\n",
  },
  cpp: {
    label: "C++",
    judge0Id: 54,
    monaco: "cpp",
    starter:
      "#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string name;\n    getline(cin, name);\n    cout << \"Hello, \" << name << \"!\" << endl;\n    return 0;\n}\n",
  },
  c: {
    label: "C",
    judge0Id: 50,
    monaco: "c",
    starter:
      "#include <stdio.h>\n#include <string.h>\n\nint main(void) {\n    char name[100];\n    if (fgets(name, sizeof name, stdin)) {\n        name[strcspn(name, \"\\n\")] = 0;\n        printf(\"Hello, %s!\\n\", name);\n    }\n    return 0;\n}\n",
  },
} as const;

export type CodeLanguage = keyof typeof CODE_LANGUAGES;
export const CODE_LANGUAGE_IDS = Object.keys(CODE_LANGUAGES) as CodeLanguage[];

export function isCodeLanguage(value: string): value is CodeLanguage {
  return (CODE_LANGUAGE_IDS as string[]).includes(value);
}

/** Largest program a student may submit (matches lms.code_submissions). */
export const MAX_SOURCE_BYTES = 65536;
