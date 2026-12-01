import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ListDialog } from "./ListDialog";

it("keeps the page's text while closed, and shows it named by its heading", async () => {
  const text = document.createElement("div");
  text.innerHTML = '<h2>Flights from Atlanta</h2><a href="/BOS">Boston</a>';
  const onClose = vi.fn();
  const { container, rerender } = render(<ListDialog open={false} onClose={onClose} text={text} />);
  expect(container.querySelector("dialog a")).toHaveAttribute("href", "/BOS");
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(<ListDialog open onClose={onClose} text={text} />);
  expect(screen.getByRole("dialog", { name: "Flights from Atlanta" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledOnce();
});
