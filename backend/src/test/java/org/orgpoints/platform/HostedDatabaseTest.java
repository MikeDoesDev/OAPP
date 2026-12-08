package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;
import org.junit.jupiter.api.Test;

/** Heroku-style database addresses become JDBC settings; local JDBC addresses are left alone. */
class HostedDatabaseTest {
  @Test
  void herokuAddressBecomesJdbcWithSslAndASmallPool() {
    var s = HostedDatabase.settings("postgres://u1abc:p%40ss%3Aword@ec2-1-2-3-4.compute-1.amazonaws.com:5432/d9xyz", null);
    assertEquals("jdbc:postgresql://ec2-1-2-3-4.compute-1.amazonaws.com:5432/d9xyz?sslmode=require", s.get("spring.datasource.url"));
    assertEquals("u1abc", s.get("spring.datasource.username"));
    assertEquals("p@ss:word", s.get("spring.datasource.password"));
    assertEquals("5", s.get("spring.datasource.hikari.maximum-pool-size"));
  }

  @Test
  void postgresqlSchemeDefaultPortAndExistingOptionsAreKept() {
    var s = HostedDatabase.settings("postgresql://user:pw@db.example.com/orgpoints?sslmode=verify-full&application_name=oa", "8");
    assertEquals("jdbc:postgresql://db.example.com:5432/orgpoints?sslmode=verify-full&application_name=oa", s.get("spring.datasource.url"));
    assertFalse(s.containsKey("spring.datasource.hikari.maximum-pool-size"), "an explicit DATABASE_POOL_SIZE wins");
  }

  @Test
  void passwordsWorkExactlyAsPastedFromSupabase() {
    // Unencoded characters that a strict URL parser rejects, plus @ and : inside the password.
    String password = "pa#ss?w/ord%z+1[2]^{x}@:end";
    var s = HostedDatabase.settings("postgresql://postgres.abcdefghijklmnop:" + password + "@aws-1-us-east-2.pooler.supabase.com:5432/postgres", null);
    assertEquals("jdbc:postgresql://aws-1-us-east-2.pooler.supabase.com:5432/postgres?sslmode=require", s.get("spring.datasource.url"));
    assertEquals("postgres.abcdefghijklmnop", s.get("spring.datasource.username"));
    assertEquals(password, s.get("spring.datasource.password"));
  }

  @Test
  void percentEncodedPasswordsAreDecodedButAPlusStaysAPlus() {
    var s = HostedDatabase.settings("postgres://u:p%40ss%3Aw%2Bord+x@db.example.com:6543/app", null);
    assertEquals("p@ss:w+ord+x", s.get("spring.datasource.password"));
    assertEquals("jdbc:postgresql://db.example.com:6543/app?sslmode=require", s.get("spring.datasource.url"));
  }

  @Test
  void localJdbcAddressesAndMissingValuesChangeNothing() {
    assertEquals(Map.of(), HostedDatabase.settings("jdbc:postgresql://localhost:5432/orgpoints", null));
    assertEquals(Map.of(), HostedDatabase.settings(null, null));
    assertEquals(Map.of(), HostedDatabase.settings("", null));
  }

  @Test
  void anAddressWithoutADatabaseIsRefusedClearly() {
    var e = assertThrows(IllegalStateException.class, () -> HostedDatabase.settings("postgres://user:pw@host:5432/", null));
    assertTrue(e.getMessage().contains("postgres://user:password@host:5432/database"));
    assertFalse(e.getMessage().contains("pw"), "the message never echoes the password");
  }
}
