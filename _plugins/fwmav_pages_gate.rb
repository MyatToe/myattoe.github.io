# frozen_string_literal: true

# Gate for the links to the 3D page and the flying game (_includes/fwmav_pages_links.liquid).
#
# Those two pages show the lab's CAD model and live outside this repository, so the links may only be
# built while `fwmav_pages.enabled` in _config.yml is exactly `true`. This hook makes that strict before
# Jekyll renders anything:
#   - anything else (missing block, false, the text "false", "yes", ...) becomes enabled: false, so the
#     include prints nothing and no page of the built site names the two pages;
#   - with true, `base` must be a plain folder path on the same host ("/fwmav"): no host, no "..", no
#     query. A wrong value stops the build instead of producing a link to somewhere else.

module FwmavPagesGate
  KEY = "fwmav_pages"
  BASE_RE = %r{\A(/[A-Za-z0-9][A-Za-z0-9._-]*)+\z}

  module_function

  def enabled?(config)
    block = config[KEY]
    block.is_a?(Hash) && block["enabled"] == true
  end

  def apply(site)
    unless enabled?(site.config)
      site.config[KEY] = { "enabled" => false }
      return
    end

    # `root: true` (exactly): the two pages sit at the root of this host (/scroll/, /game/), as on the public
    # host since 2026-12-31 (set in _config.deploy.yml). `base` is then not used.
    if site.config[KEY]["root"] == true
      site.config[KEY] = { "enabled" => true, "base" => "" }
      return
    end

    base = site.config[KEY]["base"].to_s.sub(%r{/+\z}, "")
    unless base.match?(BASE_RE) && !base.split("/").include?("..")
      raise Jekyll::Errors::FatalException,
            "fwmav_pages.base must be a folder path on this host such as /fwmav (got #{base.inspect})"
    end
    site.config[KEY] = { "enabled" => true, "base" => base }
  end
end

Jekyll::Hooks.register :site, :post_read do |site|
  FwmavPagesGate.apply(site)
end
