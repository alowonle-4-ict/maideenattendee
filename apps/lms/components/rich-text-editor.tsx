"use client";

import { Editor } from "@tinymce/tinymce-react";
import { useState } from "react";

/**
 * TinyMCE for lesson text, served from this app (public/tinymce) under the
 * GPL licence, so no TinyMCE cloud account or API key is needed. The HTML is
 * kept in a hidden input named `name`, so it posts with the surrounding form;
 * the server cleans it before saving.
 */
export function RichTextEditor({
  name,
  courseId,
  initialValue = "",
  height = 420,
}: {
  name: string;
  courseId: string;
  initialValue?: string;
  height?: number;
}) {
  const [html, setHtml] = useState(initialValue);

  return (
    <div className="space-y-1">
      <input type="hidden" name={name} value={html} />
      <Editor
        tinymceScriptSrc="/tinymce/tinymce.min.js"
        licenseKey="gpl"
        initialValue={initialValue}
        onEditorChange={(value) => setHtml(value)}
        init={{
          height,
          menubar: "edit insert format table",
          promotion: false,
          branding: false,
          plugins: "lists advlist link autolink image table code charmap searchreplace fullscreen wordcount",
          toolbar:
            "undo redo | blocks | bold italic underline strikethrough | forecolor backcolor | " +
            "alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | " +
            "link image table | charmap | removeformat code fullscreen",
          toolbar_mode: "sliding",
          block_formats: "Paragraph=p; Heading 2=h2; Heading 3=h3; Heading 4=h4; Quote=blockquote; Code=pre",
          // Images: upload to the LMS (or paste/drag), never stored inline as huge base64.
          image_title: true,
          image_caption: true,
          automatic_uploads: true,
          paste_data_images: true,
          images_file_types: "png,jpg,jpeg,gif,webp",
          images_upload_handler: async (blobInfo) => {
            const body = new FormData();
            body.append("courseId", courseId);
            body.append("file", blobInfo.blob(), blobInfo.filename());
            const response = await fetch("/api/lesson-media", { method: "POST", body });
            const data = (await response.json().catch(() => ({}))) as { location?: string; error?: { message?: string } };
            if (!response.ok || !data.location) {
              throw { message: data.error?.message ?? "Image upload failed.", remove: true };
            }
            return data.location;
          },
          table_default_styles: { "border-collapse": "collapse", width: "100%" },
          link_default_target: "_blank",
          link_assume_external_targets: "https",
          content_style:
            "body { font-family: Inter, system-ui, sans-serif; font-size: 16px; line-height: 1.6; } " +
            "table td, table th { border: 1px solid #d1d5db; padding: 6px 8px; } img { max-width: 100%; height: auto; }",
        }}
      />
    </div>
  );
}
