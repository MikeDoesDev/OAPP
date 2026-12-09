package org.orgpoints.members;

import java.util.List;

/**
 * The colors a member can pick for their profile band (T26). Only the key is stored; the colors themselves live in
 * one place on the frontend ({@code frontend/src/features/me/accents.ts}), in the same order. A profile without a
 * choice shows the first one.
 */
public final class ProfileAccents {
  public static final List<String> KEYS = List.of("navy", "royal", "gold", "green", "crimson", "slate");

  private ProfileAccents() {}
}
