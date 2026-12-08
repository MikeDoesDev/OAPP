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
 * </ul>
 *
 * Everything else, /api included, keeps Spring Security's default "no-store" headers.
 */
@Configuration
public class StaticFileCaching implements WebMvcConfigurer {

  static final CacheControl FOREVER = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
  static final CacheControl ALWAYS_CHECK = CacheControl.noCache();

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry.addResourceHandler("/assets/**").addResourceLocations("classpath:/static/assets/").setCacheControl(FOREVER);
    registry.addResourceHandler("/index.html", "/sw.js", "/manifest.json").addResourceLocations("classpath:/static/").setCacheControl(ALWAYS_CHECK);
  }
}
