package org.orgpoints.platform;

import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * How long browsers keep the app's own files (T8a).
 *
 * <ul>
 *   <li>{@code /assets/**}: the build names these after their content, so a file never changes. Browsers keep them for
 *       a year without asking again.</li>
 *   <li>The app shell ({@code /index.html}, which {@code /} and every screen address forward to), the service worker and
 *       the manifest: browsers may keep a copy but must check with the server before using it, so a new release is
 *       picked up on the next load.</li>
 *   <li>Icons and launch images (favicons, the Home Screen and manifest icons, the brand mark, {@code /startup/**}):
 *       their names stay the same when the picture changes, so a year-long "immutable" cache would keep an old icon
 *       forever. Browsers keep them for a day, then check with the server (usually a small "304 Not Modified").</li>
 * </ul>
 *
 * Everything else, /api included, keeps Spring Security's default "no-store" headers.
 */
@Configuration
public class StaticFileCaching implements WebMvcConfigurer {

  static final CacheControl FOREVER = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
  static final CacheControl ALWAYS_CHECK = CacheControl.noCache();
  static final CacheControl A_DAY = CacheControl.maxAge(Duration.ofDays(1)).cachePublic().mustRevalidate();

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry.addResourceHandler("/assets/**").addResourceLocations("classpath:/static/assets/").setCacheControl(FOREVER);
    registry.addResourceHandler("/index.html", "/sw.js", "/manifest.json").addResourceLocations("classpath:/static/").setCacheControl(ALWAYS_CHECK);
    registry.addResourceHandler("/favicon-32.png", "/favicon-64.png", "/apple-touch-icon.png", "/oa-mark.png",
        "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png").addResourceLocations("classpath:/static/").setCacheControl(A_DAY);
    registry.addResourceHandler("/startup/**").addResourceLocations("classpath:/static/startup/").setCacheControl(A_DAY);
  }
}
