import type { Document, Environment } from '../types';

interface GitHubFile {
  name: string;
  path: string;
  type: 'file' | 'dir';
  download_url?: string;
}

interface Repository {
  owner: string;
  repo: string;
  path: string;
}

const REPOS: Repository[] = [
  { owner: 'CROW-B3', repo: 'blog.crowai.dev', path: 'src/content/blog' },
  { owner: 'CROW-B3', repo: 'public-docs', path: 'docs' },
];

const GITHUB_HEADERS = (token: string) => ({
  Authorization: `token ${token}`,
  Accept: 'application/vnd.github.v3+json',
  'User-Agent': 'CROW-QnA-Service',
});

async function fetchFiles(
  env: Environment,
  repo: Repository
): Promise<GitHubFile[]> {
  const res = await fetch(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${repo.path}`,
    { headers: GITHUB_HEADERS(env.GITHUB_TOKEN) }
  );
  if (!res.ok) return [];
  return res.json();
}

async function fetchContent(
  env: Environment,
  url: string
): Promise<string | null> {
  const res = await fetch(url, { headers: GITHUB_HEADERS(env.GITHUB_TOKEN) });
  if (!res.ok) return null;
  return res.text();
}

function processContent(
  content: string,
  repoName: string,
  filePath: string
): Document[] {
  const clean = content.replace(/^---[\s\S]*?---\n*/, '');
  const chunks = clean
    .split('\n')
    .map(c => c.trim())
    .filter(c => c.length > 20);
  return chunks.map((chunk, i) => ({
    id: `${repoName}:${filePath}:${i}`,
    content: chunk,
  }));
}

export async function fetchAllDocuments(env: Environment): Promise<Document[]> {
  const markdownFiles = await Promise.all(
    REPOS.map(async repo => {
      const files = await fetchFiles(env, repo);
      const filtered = files.filter(
        f => f.type === 'file' && f.download_url && /\.(?:md|mdx)$/.test(f.name)
      );
      return filtered.map(file => ({ repoName: repo.repo, file }));
    })
  );

  const fileContents = await Promise.all(
    markdownFiles.flat().map(({ repoName, file }) =>
      fetchContent(env, file.download_url!).then(content => ({
        repoName,
        file,
        content,
      }))
    )
  );

  return fileContents
    .filter(({ content }) => content !== null)
    .flatMap(({ repoName, file, content }) =>
      processContent(content!, repoName, file.path)
    );
}
