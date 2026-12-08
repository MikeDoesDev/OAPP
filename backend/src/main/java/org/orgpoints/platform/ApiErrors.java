package org.orgpoints.platform;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;
@RestControllerAdvice
public class ApiErrors {
 @ExceptionHandler(ApiException.class)
 ResponseEntity<?> known(ApiException ex) { return ResponseEntity.status(ex.status).body(Map.of("code",ex.code,"message",ex.getMessage())); }
 @ExceptionHandler({MethodArgumentNotValidException.class,MethodArgumentTypeMismatchException.class,HttpMessageNotReadableException.class})
 ResponseEntity<?> invalid(Exception ex) { return ResponseEntity.unprocessableEntity().body(Map.of("code","INVALID_INPUT","message","Check the submitted fields and try again.")); }
 @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
 ResponseEntity<?> tooLarge(Exception ex) { return ResponseEntity.status(413).body(Map.of("code","PHOTO","message","Use a photo up to 20 MB.")); }
 private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(ApiErrors.class);
 /** A conflicting write that slipped past the service checks (e.g. two requests racing): a clean 409, no SQL details. */
 @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
 ResponseEntity<?> conflict(Exception ex){log.warn("Data conflict: {}",ex.getClass().getSimpleName());return ResponseEntity.status(409).body(Map.of("code","CONFLICT","message","That change conflicts with another one. Refresh and try again."));}
 /** Spring's own HTTP errors (404, 405, 400...) keep their status; anything unexpected becomes a generic 500 that is logged, never shown. */
 @ExceptionHandler(Exception.class)
 ResponseEntity<?> unexpected(Exception ex){
  if(ex instanceof org.springframework.web.ErrorResponse er){int s=er.getStatusCode().value();return ResponseEntity.status(s).body(Map.of("code","HTTP_"+s,"message",s==404?"Not found.":"The request could not be completed."));}
  log.error("Unexpected error",ex);
  return ResponseEntity.status(500).body(Map.of("code","SERVER_ERROR","message","Something went wrong on our side. Try again in a moment."));
 }
}
