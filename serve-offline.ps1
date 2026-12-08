param(
  [int]$Port = 4173
)

$ErrorActionPreference = 'Stop'
$distDir = Join-Path $PSScriptRoot 'dist'
if (-not (Test-Path $distDir)) {
  throw "dist folder not found at $distDir. Run 'npm run build' first."
}

$url = "http://127.0.0.1:$Port/"

# Check if already running on this port
$tcp = New-Object System.Net.Sockets.TcpClient
try {
  $tcp.Connect('127.0.0.1', $Port)
  $tcp.Close()
  # Already running -> nothing to start
  exit 0
} catch {
  # Not running yet -> start listener
}

$mimeTypes = @{
  '.html'        = 'text/html; charset=utf-8'
  '.js'          = 'application/javascript; charset=utf-8'
  '.mjs'         = 'application/javascript; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.jpg'         = 'image/jpeg'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.ico'         = 'image/x-icon'
  '.woff2'       = 'font/woff2'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
$listener.Start()

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $reqPath = $context.Request.Url.LocalPath
    if ($reqPath -eq '/' -or [string]::IsNullOrWhiteSpace($reqPath)) {
      $reqPath = '/index.html'
    }
    $relPath = $reqPath.TrimStart('/').Replace('/', '\')
    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $distDir $relPath))

    # Security: prevent path traversal outside dist/
    if (-not $fullPath.StartsWith([System.IO.Path]::GetFullPath($distDir)) -or -not (Test-Path $fullPath -PathType Leaf)) {
      $fullPath = Join-Path $distDir 'index.html'
    }

    $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
    $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
    $bytes = [System.IO.File]::ReadAllBytes($fullPath)

    $context.Response.ContentType = $contentType
    $context.Response.ContentLength64 = $bytes.Length
    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $context.Response.OutputStream.Close()
  }
} finally {
  $listener.Stop()
}
