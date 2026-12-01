import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WelcomeDialog } from "./WelcomeDialog";

vi.mock("@/components/common/Dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

it("links the blog only when the build says there is one", () => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  const dialog = <WelcomeDialog open onClose={vi.fn()} />;
  const { rerender } = render(dialog);
  expect(screen.queryByRole("link", { name: "blog" })).toBeNull();
  root.dataset.blog = "";
  rerender(<WelcomeDialog open onClose={vi.fn()} />);
  expect(screen.getByRole("link", { name: "blog" })).toHaveAttribute("href", "/blog");
  expect(screen.getByRole("link", { name: "All airports" })).toHaveAttribute("href", "/airports");
  root.remove();
});
