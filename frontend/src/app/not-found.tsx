import { ErrorScreen } from "@/components/nx/error-screen";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-6">
      <ErrorScreen
        scene="lost"
        title="This page doesn't exist"
        description="The link may be old, or the page may have moved. Projects, requests and documents you can open are all reachable from home."
        homeHref="/"
        homeLabel="Go home"
      />
    </main>
  );
}
