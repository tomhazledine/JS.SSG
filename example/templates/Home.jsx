const Home = ({ content, site }) => (
    <html lang="en">
        <body>
            <h1>The home layout</h1>
            <div dangerouslySetInnerHTML={{ __html: content }} />
            <ul>
                {site.posts.map(post => (
                    <li>
                        <a href={post.url}>{post.frontmatter.title}</a>
                    </li>
                ))}
            </ul>
        </body>
    </html>
);

export default Home;
