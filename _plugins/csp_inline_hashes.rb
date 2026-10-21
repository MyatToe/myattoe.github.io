# frozen_string_literal: true

# Fills the __CSP_INLINE_HASHES__ placeholder in the Content-Security-Policy <meta>
# (see _includes/head.liquid) with SHA-256 hashes of every inline <script> and every
# inline event-handler attribute (onerror="...") found in the final HTML.
#
# It runs as a :site, :post_write hook, i.e. after jekyll-minifier has written the
# files, so the hashes always match the bytes that are served. This keeps
# script-src free of 'unsafe-inline' without hand-maintaining a hash list that
# would break on every theme update or search-index change.
#
# If this plugin does not run (for example `jekyll build --safe`), the placeholder
# is left in place, browsers ignore it as an unknown source expression and every
# inline script is blocked (fail closed): dark-mode init, search and back-to-top
# would stop working, so keep the plugin enabled.

require "base64"
require "cgi"
require "digest"

module CspInlineHashes
  PLACEHOLDER = "__CSP_INLINE_HASHES__"
  SCRIPT_RE = %r{<script\b([^>]*)>(.*?)</script>}mi
  HANDLER_RE = /\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/i
  JS_TYPES = %w[text/javascript application/javascript module text/ecmascript application/ecmascript].freeze

  module_function

  # Browsers hash the script text as parsed, and the HTML parser normalises CR LF and
  # lone CR to LF before anything else, so the hash must be taken over the normalised
  # text (matters on Windows, where Jekyll writes CRLF files; a no-op on Linux CI).
  def sha256(text)
    normalised = text.gsub("\r\n", "\n").tr("\r", "\n")
    "'sha256-#{Base64.strict_encode64(Digest::SHA256.digest(normalised))}'"
  end

  def inline_script_hashes(html)
    hashes = []
    html.scan(SCRIPT_RE) do |attrs, body|
      next if attrs =~ /\bsrc\s*=/i

      type = attrs[/\btype\s*=\s*["']?([^"'\s>]+)/i, 1]
      next if type && !JS_TYPES.include?(type.downcase) # application/ld+json etc. never execute

      hashes << sha256(body)
    end
    hashes.uniq
  end

  def handler_hashes(html)
    hashes = []
    html.scan(HANDLER_RE) { |dq, sq| hashes << sha256(CGI.unescapeHTML(dq || sq)) }
    hashes.uniq
  end

  def process(path)
    html = File.binread(path).force_encoding(Encoding::UTF_8)
    return unless html.valid_encoding? && html.include?(PLACEHOLDER)

    sources = inline_script_hashes(html)
    attrs = handler_hashes(html)
    sources += ["'unsafe-hashes'"] + attrs unless attrs.empty?
    File.binwrite(path, html.gsub(PLACEHOLDER, sources.join(" ")))
  end
end

Jekyll::Hooks.register :site, :post_write do |site|
  Dir.glob(File.join(site.dest, "**", "*.html")).each { |file| CspInlineHashes.process(file) }
end
