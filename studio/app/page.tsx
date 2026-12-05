import { getSchema } from "@semipress/cli/lib";

export default function Home() {
  return <main className="p-6 font-serif">Semipress Studio: {getSchema().post.frontmatter.length} post fields</main>;
}
