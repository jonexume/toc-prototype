import {defineConfig, defineType} from "sanity";
import {structureTool} from "sanity/structure";

const required = rule => rule.required();
const event = defineType({
  name: "tocEvent", title: "Event", type: "document",
  fields: [
    {name: "title", title: "Event name", type: "string", validation: required},
    {name: "flyer", title: "Event flyer", type: "image", validation: required},
    {name: "alt", title: "Image description", type: "string", validation: required},
    {name: "summary", title: "Short description", type: "text", rows: 4,
      validation: rule => rule.required().max(420)},
    {name: "start", title: "Starts", type: "datetime", validation: required},
    {name: "end", title: "Ends", type: "datetime", validation: rule => rule.required()
      .custom((end, {document}) => !document?.start || Date.parse(end) > Date.parse(document.start)
        || "End must be after the start.")},
    {name: "location", title: "Venue and city, or Online", type: "string", validation: required},
    {name: "online", title: "Virtual attendance available", type: "boolean", initialValue: false},
    {name: "host", title: "Hosted by", type: "string", initialValue: "community",
      options: {layout: "radio", list: [{title: "ToC", value: "toc"}, {title: "Community partner", value: "community"}]},
      validation: required},
    {name: "url", title: "Public event or registration link", type: "url",
      validation: rule => rule.required().uri({scheme: ["https"]})}
  ],
  preview: {select: {title: "title", media: "flyer", subtitle: "location"}}
});

export default defineConfig({
  name: "toc", title: "Technologists of Color",
  projectId: "6rc3bn7z", dataset: "production",
  plugins: [structureTool()],
  schema: {types: [event]}
});
