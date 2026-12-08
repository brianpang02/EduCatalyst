"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { Course, CourseColor, CourseInput } from "@/lib/types";
import { Segmented } from "../../ui";

const SEMESTERS = ["Semester 1", "Semester 2", "Special term"] as const;
export const COLOURS: { value: CourseColor; label: string }[] = [
  { value: "green", label: "Green" },
  { value: "blue", label: "Blue" },
  { value: "rose", label: "Rose" },
  { value: "gold", label: "Gold" },
];

// A term is stored as "<year> / <semester>". Older or hand-typed terms may not split that way,
// in which case the whole term stays in the year field and no semester is added on save.
function splitTerm(term: string): { year: string; semester: string } {
  const match = term.match(/^(.*) \/ (Semester 1|Semester 2|Special term)$/);
  return match ? { year: match[1], semester: match[2] } : { year: term, semester: "" };
}

// The course fields shared by Create course and Settings. Reads its values from the form on
// submit through readCourseFields(), so the parent keeps the usual form validation.
export function CourseFields({ initial, autoFocus = false }: { initial?: Course; autoFocus?: boolean }) {
  const currentYear = new Date().getFullYear();
  const start = initial ? splitTerm(initial.term) : { year: `${currentYear} / ${currentYear + 1}`, semester: "Semester 1" };
  const [semester, setSemester] = useState(start.semester);
  const [color, setColor] = useState<CourseColor>(initial?.color ?? "green");
  const options = [...(start.semester ? [] : [{ value: "", label: "None" }]), ...SEMESTERS.map((value) => ({ value, label: value }))];
  return (
    <>
      <label className="field">
        Course name <span className="required">*</span>
        <input name="name" required maxLength={160} defaultValue={initial?.name} placeholder="e.g. Introduction to Data Analytics" autoFocus={autoFocus} data-autofocus={autoFocus || undefined} />
      </label>
      <div className="form-grid">
        <label className="field">
          Course code <span className="required">*</span>
          <input
            name="code"
            required
            maxLength={30}
            pattern="[A-Za-z0-9 _\-]+"
            title="Letters, numbers, spaces, hyphens and underscores only"
            defaultValue={initial?.code}
            placeholder="e.g. IS4401"
            className="uppercase"
          />
        </label>
        <label className="field">
          Academic year <span className="required">*</span>
          <input name="year" required maxLength={40} defaultValue={start.year} />
        </label>
      </div>
      <div>
        <span className="field-label">Semester</span>
        <input type="hidden" name="semester" value={semester} />
        <div className="course-field-control">
          <Segmented label="Semester" options={options} value={semester} onChange={setSemester} block />
        </div>
      </div>
      <label className="field">
        Description <span className="optional">Optional</span>
        <textarea name="description" rows={3} maxLength={1500} defaultValue={initial?.description} placeholder="Course overview or learning objectives" />
      </label>
      <div>
        <span className="field-label">Course colour</span>
        <input type="hidden" name="color" value={color} />
        <div className="swatches" role="radiogroup" aria-label="Course colour">
          {COLOURS.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              role="radio"
              className={`swatch theme-${value} ${color === value ? "chosen" : ""}`}
              aria-label={label}
              aria-checked={color === value}
              title={label}
              onClick={() => setColor(value)}
            >
              {color === value && <Check size={17} />}
            </button>
          ))}
          <span className="swatch-name">{COLOURS.find((item) => item.value === color)?.label}</span>
        </div>
      </div>
    </>
  );
}

export function readCourseFields(form: HTMLFormElement): CourseInput {
  const values = new FormData(form);
  const year = String(values.get("year")).trim();
  const semester = String(values.get("semester") ?? "");
  return {
    code: String(values.get("code")).trim(),
    name: String(values.get("name")).trim(),
    term: semester ? `${year} / ${semester}` : year,
    description: String(values.get("description")).trim(),
    color: String(values.get("color")) as CourseColor,
  };
}
