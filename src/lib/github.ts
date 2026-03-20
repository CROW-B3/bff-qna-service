import type { Document, Environment } from '../types';
import ky from 'ky';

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

const MARKDOWN_EXTENSION_REGEX = /\.(?:md|mdx)$/;
const FRONTMATTER_REGEX = /^---[\s\S]*?---\n*/;

async function fetchFiles(
  env: Environment,
  repo: Repository
): Promise<GitHubFile[]> {
  try {
    return await ky(
      `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${repo.path}`,
      { headers: GITHUB_HEADERS(env.GITHUB_TOKEN) }
    ).json();
  } catch {
    return [];
  }
}

async function fetchContent(
  env: Environment,
  url: string
): Promise<string | null> {
  try {
    return await ky(url, { headers: GITHUB_HEADERS(env.GITHUB_TOKEN) }).text();
  } catch {
    return null;
  }
}

const isMarkdown = (f: GitHubFile) =>
  f.type === 'file' && f.download_url && MARKDOWN_EXTENSION_REGEX.test(f.name);

async function fetchMarkdownFromRepo(
  env: Environment,
  repo: Repository
): Promise<Array<{ repoName: string; file: GitHubFile }>> {
  const files = await fetchFiles(env, repo);
  const markdownFiles = files.filter(isMarkdown);
  return markdownFiles.map(file => ({
    repoName: repo.repo,
    file,
  }));
}

async function fetchFileContents(
  env: Environment,
  markdownFiles: Array<{ repoName: string; file: GitHubFile }>
): Promise<
  Array<{ repoName: string; file: GitHubFile; content: string | null }>
> {
  return Promise.all(
    markdownFiles.map(async ({ repoName, file }) => {
      const content = await fetchContent(env, file.download_url!);
      return { repoName, file, content };
    })
  );
}

function processContent(
  content: string,
  repoName: string,
  filePath: string
): Document[] {
  const clean = content.replace(FRONTMATTER_REGEX, '');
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
  const markdownFilesByRepo = await Promise.all(
    REPOS.map(repo => fetchMarkdownFromRepo(env, repo))
  );

  const allMarkdownFiles = markdownFilesByRepo.flat();

  const filesWithContent = await fetchFileContents(env, allMarkdownFiles);

  const validFiles = filesWithContent.filter(({ content }) => content !== null);

  const documents = validFiles.flatMap(({ repoName, file, content }) =>
    processContent(content!, repoName, file.path)
  );

  return documents;
}
