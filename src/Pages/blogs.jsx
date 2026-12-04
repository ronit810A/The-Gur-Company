import BlogBanner from "../Component/BlogPageData/BlogBanner";
import BlogFeatured from "../Component/BlogPageData/BlogFeatured";
import BlogGrid from "../Component/BlogPageData/BlogGrid";
import CuratedSection from "../Component/HomePageData/curated-section";

import "../Css/blog.css";

function Blogs() {
  return (
    <main className="blog-page">
      <BlogBanner />
      <BlogFeatured />
      <CuratedSection />
      <BlogGrid />
    </main>
  );
}

export default Blogs;
