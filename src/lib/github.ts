import type { Document, Environment } from '../types';

interface GitHubContent {
  name: string;
  path: string;
  type: 'file' | 'dir';
  download_url?: string;
}

interface RepoConfig {
  owner: string;
  repo: string;
  path: string;
  baseUrl: string;
}

const REPOS: RepoConfig[] = [
  {
    owner: 'CROW-B3',
    repo: 'blog.crowai.dev',
    path: 'src/content/blog',
    baseUrl: 'https://blog.crowai.dev',
  },
  {
    owner: 'CROW-B3',
    repo: 'public-docs',
    path: 'docs',
    baseUrl: 'https://docs.crowai.dev',
  },
];

const MAX_CHUNK_SIZE = 500;

async function fetchRepoContents(
  env: Environment,
  config: RepoConfig
): Promise<GitHubContent[]> {
  const url = `https://api.github.com/repos/${config.owner}/${config.repo}/contents/${config.path}`;

  const response = await fetch(url, {
    headers: {
      Authorization: `token ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'CROW-QnA-Service',
    },
  });

  if (!response.ok) {
    console.error(`Failed to fetch ${config.repo}: ${response.status}`);
    return [];
  }

  return response.json();
}

async function fetchFileContent(env: Environment, downloadUrl: string): Promise<string> {
  const response = await fetch(downloadUrl, {
    headers: {
      Authorization: `token ${env.GITHUB_TOKEN}`,
      'User-Agent': 'CROW-QnA-Service',
    },
  });

  if (!response.ok) {
    console.error(`Failed to fetch file: ${response.status}`);
    return '';
  }

  return response.text();
}

function extractTitle(content: string, filename: string): string {
  const titleMatch = content.match(/^#\s+(.+)$/m);
  if (titleMatch) return titleMatch[1];

  const frontmatterMatch = content.match(/^---[\s\S]*?title:\s*["']?([^"'\n]+)["']?[\s\S]*?---/);
  if (frontmatterMatch) return frontmatterMatch[1];

  return filename.replace(/\.(md|mdx)$/, '').replace(/-/g, ' ');
}

function removeFrontmatter(content: string): string {
  return content.replace(/^---[\s\S]*?---\n*/, '');
}

function chunkContent(content: string): string[] {
  const cleanContent = removeFrontmatter(content);
  const paragraphs = cleanContent.split(/\n\n+/);
  const chunks: string[] = [];
  let currentChunk = '';

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;

    if (currentChunk.length + trimmed.length + 2 > MAX_CHUNK_SIZE) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
      }
      if (trimmed.length > MAX_CHUNK_SIZE) {
        const words = trimmed.split(/\s+/);
        let wordChunk = '';
        for (const word of words) {
          if (wordChunk.length + word.length + 1 > MAX_CHUNK_SIZE) {
            if (wordChunk) chunks.push(wordChunk.trim());
            wordChunk = word;
          } else {
            wordChunk += (wordChunk ? ' ' : '') + word;
          }
        }
        if (wordChunk) currentChunk = wordChunk;
      } else {
        currentChunk = trimmed;
      }
    } else {
      currentChunk += (currentChunk ? '\n\n' : '') + trimmed;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }

  return chunks.filter((c) => c.length > 20);
}

function generateDocumentId(source: string, path: string, index: number): string {
  return `${source}:${path}:${index}`;
}

function buildDocumentUrl(config: RepoConfig, filePath: string): string {
  const slug = filePath
    .replace(config.path + '/', '')
    .replace(/\.(md|mdx)$/, '');
  return `${config.baseUrl}/${slug}`;
}

export async function fetchAllDocuments(env: Environment): Promise<Document[]> {
  const documents: Document[] = [];

  for (const config of REPOS) {
    const contents = await fetchRepoContents(env, config);

    for (const item of contents) {
      if (item.type !== 'file') continue;
      if (!item.name.match(/\.(md|mdx)$/)) continue;
      if (!item.download_url) continue;

      const content = await fetchFileContent(env, item.download_url);
      if (!content) continue;

      const title = extractTitle(content, item.name);
      const chunks = chunkContent(content);
      const url = buildDocumentUrl(config, item.path);

      for (let i = 0; i < chunks.length; i++) {
        documents.push({
          id: generateDocumentId(config.repo, item.path, i),
          content: chunks[i],
          metadata: {
            source: config.repo,
            title,
            url,
            path: item.path,
          },
        });
      }
    }
  }

  return documents;
}
