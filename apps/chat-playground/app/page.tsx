import { Playground } from "./playground";

export default async function Page({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const { user } = await searchParams;
  if (user) return <Playground userId={user} />;

  return (
    <main>
      <h1>Chat playground</h1>
      <form>
        <label>
          User ID <input name="user" required />
        </label>{" "}
        <button>Open</button>
      </form>
    </main>
  );
}
