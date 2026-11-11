package org.orgpoints;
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
 ResponseEntity<?> tooLarge(Exception ex) { return ResponseEntity.status(413).body(Map.of("code","PHOTO","message","Use an image up to 5 MB.")); }
}
