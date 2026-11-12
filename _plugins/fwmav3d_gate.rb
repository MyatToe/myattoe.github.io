# frozen_string_literal: true

# Gate for the 3D vehicle block (_includes/fwmav3d.liquid).
#
# While `fwmav_3d` in _config.yml is not true, nothing of the block may reach the built site: this hook
# drops the whole assets/fwmav3d/ folder (model, three.js, scripts, poster) and the local preview page
# before Jekyll renders anything. The include itself also prints nothing in that case.
#
# Note: this keeps the files out of the BUILT SITE only. They are still in the repository.

module Fwmav3dGate
  ASSET_DIR = "/assets/fwmav3d/"
  PREVIEW_PAGE = "fwmav3d_preview.md"

  module_function

  def enabled?(site)
    site.config["fwmav_3d"] == true
  end

  def apply(site)
    return if enabled?(site)

    site.static_files.reject! { |f| f.relative_path.start_with?(ASSET_DIR) }
    site.pages.reject! { |p| File.basename(p.path.to_s) == PREVIEW_PAGE || p.url.to_s.start_with?(ASSET_DIR) }
  end
end

Jekyll::Hooks.register :site, :post_read do |site|
  Fwmav3dGate.apply(site)
end
