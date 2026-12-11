import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WelcomeDialog } from "./WelcomeDialog";

vi.mock("@/components/common/Dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

it("links the blog the build names, only when there is one", () => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  const dialog = <WelcomeDialog open onClose={vi.fn()} path="/ATL" />;
  const { rerender } = render(dialog);
  expect(screen.queryByRole("link", { name: "Blog" })).toBeNull();
  root.dataset.blog = "/blog";
  rerender(<WelcomeDialog open onClose={vi.fn()} path="/ATL" />);
  expect(screen.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  expect(screen.getByRole("link", { name: "All airports" })).toHaveAttribute("href", "/airports");
  root.remove();
});

it("links the same page in each other language, named in that language", () => {
  render(<WelcomeDialog open onClose={vi.fn()} path="/ATL?month=2026-11" />);
  const languages = screen.getByRole("list", { name: "Language" });
  const links = [...languages.querySelectorAll("a")].map((a) => [
    a.textContent,
    a.getAttribute("href"),
  ]);
  expect(links).toEqual([
    ["Español", "/es/ATL?month=2026-11"],
    ["Français", "/fr/ATL?month=2026-11"],
    ["Português", "/pt/ATL?month=2026-11"],
  ]);
});
