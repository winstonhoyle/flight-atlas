/** The blog the app links, from the build's `data-blog`: the page's language's, else English's. */
export const blogHref = () => document.getElementById("root")?.dataset.blog || null;
