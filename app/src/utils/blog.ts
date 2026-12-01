/** Whether the site has articles: the build sets `data-blog`, on English pages only. */
export const hasBlog = () => document.getElementById("root")?.dataset.blog !== undefined;
