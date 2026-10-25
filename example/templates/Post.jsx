const Post = ({ content, page }) => (
    <html lang="en">
        <body>
            <h1>{page.title}</h1>
            <h2>(Using the "Post" layout)</h2>
            <div dangerouslySetInnerHTML={{ __html: content }} />
        </body>
    </html>
);

export default Post;
